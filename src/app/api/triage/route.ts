import { NextRequest, NextResponse } from "next/server";
import { runFireworksTriage } from "@/lib/fireworks";
import { computeAuditReceipt, runDeterministicPolicyChecks } from "@/lib/policy-engine";
import { InvoiceCase, ModelProfileId, TriageDecision, TriageResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function resolveFinalDecision(
  aiDecision: TriageDecision,
  hardBlockDecision: TriageDecision | null,
  hardBlockReason?: string
): { finalDecision: TriageDecision; policyOverrodeAi: boolean; overrideReason?: string } {
  if (!hardBlockDecision) {
    return { finalDecision: aiDecision, policyOverrodeAi: false };
  }
  const severity: Record<TriageDecision, number> = {
    AUTO_APPROVE: 0,
    REQUEST_CREDIT_MEMO: 1,
    HOLD_FOR_CFO: 2,
    BLOCK_FRAUD: 3,
  };
  if (severity[aiDecision] < severity[hardBlockDecision]) {
    return {
      finalDecision: hardBlockDecision,
      policyOverrodeAi: true,
      overrideReason: hardBlockReason,
    };
  }
  return { finalDecision: aiDecision, policyOverrodeAi: false };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const invoiceCase = body.invoiceCase as InvoiceCase | undefined;
    const profileId = (body.profileId as ModelProfileId) || "ultrafast";

    if (!invoiceCase || !invoiceCase.invoiceNumber) {
      return NextResponse.json({ error: "Missing valid invoiceCase payload." }, { status: 400 });
    }

    const { checks, hardBlockDecision, hardBlockReason } = runDeterministicPolicyChecks(invoiceCase);
    const { ai, telemetry } = await runFireworksTriage(invoiceCase, checks, profileId);
    const { finalDecision, policyOverrodeAi, overrideReason } = resolveFinalDecision(
      ai.decision,
      hardBlockDecision,
      hardBlockReason
    );

    const timestampUtc = new Date().toISOString();
    const auditReceipt = computeAuditReceipt({
      caseId: invoiceCase.id,
      invoiceNumber: invoiceCase.invoiceNumber,
      finalDecision,
      modelId: telemetry.modelId,
      timestampUtc,
    });

    const result: TriageResult = {
      caseId: invoiceCase.id,
      invoiceNumber: invoiceCase.invoiceNumber,
      finalDecision,
      policyOverrodeAi,
      overrideReason,
      ai,
      deterministicChecks: checks,
      telemetry,
      auditReceipt,
    };

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Triage failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
