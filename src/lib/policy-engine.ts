import crypto from "crypto";
import { DeterministicRuleResult, InvoiceCase, TriageDecision } from "./types";

export const POLICY_THRESHOLDS = {
  PRICE_VARIANCE_PCT: 2.0,
  CFO_DUAL_SIGNOFF_USD: 25000,
  SPLIT_PO_WINDOW_USD: 50000,
};

export function runDeterministicPolicyChecks(c: InvoiceCase): {
  checks: DeterministicRuleResult[];
  hardBlockDecision: TriageDecision | null;
  hardBlockReason?: string;
} {
  const checks: DeterministicRuleResult[] = [];
  let hardBlockDecision: TriageDecision | null = null;
  let hardBlockReason: string | undefined;

  // Rule 1: Duplicate Invoice ID Check
  const isDuplicate = c.priorPaidInvoiceIds.some(
    (id) => id.trim().toUpperCase() === c.invoiceNumber.trim().toUpperCase()
  );
  checks.push({
    ruleId: "POL-001",
    name: "Duplicate Invoice Ledger Check",
    status: isDuplicate ? "BLOCK" : "PASS",
    detail: isDuplicate
      ? `Invoice ${c.invoiceNumber} already exists in settled AP ledger.`
      : `No prior settlement found for ${c.invoiceNumber}.`,
  });
  if (isDuplicate) {
    hardBlockDecision = "BLOCK_FRAUD";
    hardBlockReason = "POL-001 deterministic block: exact duplicate invoice ID already settled.";
  }

  // Rule 2: Bank Account Change / BEC Hold
  checks.push({
    ruleId: "POL-002",
    name: "Vendor Master Bank-Change Guard (BEC)",
    status: c.bankAccountChanged ? "BLOCK" : "PASS",
    detail: c.bankAccountChanged
      ? "Unverified beneficiary bank change detected; mandatory out-of-band callback hold."
      : "Beneficiary bank matches verified vendor master record.",
  });
  if (c.bankAccountChanged && !hardBlockDecision) {
    hardBlockDecision = "BLOCK_FRAUD";
    hardBlockReason = "POL-002 deterministic block: unverified bank detail change requires BEC fraud hold.";
  }

  // Rule 3: 3-Way Match Price Variance (>2%)
  const varianceUsd = c.invoiceAmountUsd - c.poAmountUsd;
  const variancePct = c.poAmountUsd > 0 ? (varianceUsd / c.poAmountUsd) * 100 : 0;
  const overTolerance = variancePct > POLICY_THRESHOLDS.PRICE_VARIANCE_PCT;
  checks.push({
    ruleId: "POL-003",
    name: "3-Way PO Price Tolerance (±2.0%)",
    status: overTolerance ? "WARN" : "PASS",
    detail: overTolerance
      ? `Invoice exceeds PO by $${varianceUsd.toLocaleString()} (+${variancePct.toFixed(1)}%), breaching 2.0% cap.`
      : `Invoice amount ($${c.invoiceAmountUsd.toLocaleString()}) within PO tolerance ($${c.poAmountUsd.toLocaleString()}).`,
  });

  // Rule 4: Goods Receipt (GRN) Completeness
  const partialGrn = c.grnReceivedPct < 100;
  checks.push({
    ruleId: "POL-004",
    name: "Goods Receipt Note (GRN) Completeness",
    status: partialGrn ? "WARN" : "PASS",
    detail: partialGrn
      ? `Only ${c.grnReceivedPct}% of PO goods received; short-ship / early billing hold.`
      : "100% goods/services receipt confirmed in ERP.",
  });

  // Rule 5: Split-PO Structuring / CFO Dual-Signoff Threshold
  const splitPoSuspected =
    c.invoiceAmountUsd < POLICY_THRESHOLDS.CFO_DUAL_SIGNOFF_USD &&
    c.relatedPosLast7DaysUsd >= POLICY_THRESHOLDS.SPLIT_PO_WINDOW_USD;
  const requiresCfo = c.invoiceAmountUsd >= POLICY_THRESHOLDS.CFO_DUAL_SIGNOFF_USD || splitPoSuspected;

  checks.push({
    ruleId: "POL-005",
    name: "CFO Dual-Signoff & Split-PO Structuring Gate",
    status: splitPoSuspected ? "BLOCK" : requiresCfo ? "WARN" : "PASS",
    detail: splitPoSuspected
      ? `7-day vendor PO total ($${c.relatedPosLast7DaysUsd.toLocaleString()}) breaches $50K structuring rule while single invoice sits under $25K threshold.`
      : requiresCfo
      ? `Invoice ≥ $25,000 requires CFO dual-signoff before payment release.`
      : "Below $25,000 auto-release authority limit with no split-PO pattern.",
  });

  if (splitPoSuspected && !hardBlockDecision) {
    hardBlockDecision = "HOLD_FOR_CFO";
    hardBlockReason = "POL-005 deterministic hold: split-PO structuring pattern requires CFO review.";
  }

  if (!hardBlockDecision && (overTolerance || partialGrn)) {
    hardBlockDecision = "REQUEST_CREDIT_MEMO";
    hardBlockReason = "POL-003/004 deterministic hold: price variance or partial GRN cannot auto-approve.";
  }

  if (!hardBlockDecision && requiresCfo) {
    hardBlockDecision = "HOLD_FOR_CFO";
    hardBlockReason = "POL-005 deterministic hold: invoice >= $25,000 requires CFO dual-signoff.";
  }

  return { checks, hardBlockDecision, hardBlockReason };
}

export function computeAuditReceipt(payload: {
  caseId: string;
  invoiceNumber: string;
  finalDecision: TriageDecision;
  modelId: string;
  timestampUtc: string;
}): { decisionHash: string; timestampUtc: string; engineVersion: string } {
  const raw = JSON.stringify(payload);
  const decisionHash = crypto.createHash("sha256").update(raw).digest("hex").slice(0, 24);
  return {
    decisionHash: `vg_${decisionHash}`,
    timestampUtc: payload.timestampUtc,
    engineVersion: "cubiczan-velocitygate-1.0",
  };
}
