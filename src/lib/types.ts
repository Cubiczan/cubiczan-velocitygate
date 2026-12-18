export type ModelProfileId = "ultrafast" | "standard" | "kimi-fast";

export interface ModelProfile {
  id: ModelProfileId;
  label: string;
  shortLabel: string;
  modelId: string;
  badge: string;
  description: string;
}

export const MODEL_PROFILES: Record<ModelProfileId, ModelProfile> = {
  ultrafast: {
    id: "ultrafast",
    label: "DeepSeek V4.1 Flash 1214 (Ultra-Fast)",
    shortLabel: "DeepSeek V4.1 Ultra-Fast",
    modelId: "accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast",
    badge: "ULTRA-FAST",
    description: "Fireworks Ultra-Fast speculative open-weight router for sub-second finance gating",
  },
  standard: {
    id: "standard",
    label: "DeepSeek V4.1 Flash 1214 (Standard)",
    shortLabel: "DeepSeek V4.1 Standard",
    modelId: "accounts/fireworks/models/deepseek-v4p1-flash-1214",
    badge: "STANDARD",
    description: "Baseline serverless open-weight deployment for side-by-side latency comparison",
  },
  "kimi-fast": {
    id: "kimi-fast",
    label: "Kimi K3 Fast (Open-Weight)",
    shortLabel: "Kimi K3 Fast",
    modelId: "accounts/fireworks/routers/kimi-k3-fast",
    badge: "OPEN-WEIGHT",
    description: "Alternative open-weight fast router for multi-model consensus & fallback",
  },
};

export interface InvoiceCase {
  id: string;
  title: string;
  category:
    | "BEC_FRAUD"
    | "TARIFF_VARIANCE"
    | "DUPLICATE_INVOICE"
    | "CLEAN_MATCH"
    | "SPLIT_PO_EVASION"
    | "FREIGHT_DISPUTE";
  invoiceNumber: string;
  vendorName: string;
  vendorCountry: string;
  vendorVerified: boolean;
  poNumber: string;
  poAmountUsd: number;
  grnReceivedPct: number;
  invoiceAmountUsd: number;
  currency: string;
  bankAccountChanged: boolean;
  bankChangeDetails?: string;
  priorPaidInvoiceIds: string[];
  relatedPosLast7DaysUsd: number;
  lineItems: string[];
  supplierNote: string;
  erpContext: string;
}

export interface DeterministicRuleResult {
  ruleId: string;
  name: string;
  status: "PASS" | "WARN" | "BLOCK";
  detail: string;
}

export type TriageDecision = "AUTO_APPROVE" | "HOLD_FOR_CFO" | "BLOCK_FRAUD" | "REQUEST_CREDIT_MEMO";

export interface AiTriageOutput {
  decision: TriageDecision;
  risk_score: number;
  confidence: number;
  exception_type: string;
  executive_summary: string;
  policy_citations: string[];
  recommended_actions: string[];
  vendor_email_draft: string;
}

export interface TelemetryMetrics {
  modelId: string;
  profileId: ModelProfileId;
  ttftMs: number;
  totalMs: number;
  promptTokens: number;
  completionTokens: number;
  tokensPerSec: number;
}

export interface TriageResult {
  caseId: string;
  invoiceNumber: string;
  finalDecision: TriageDecision;
  policyOverrodeAi: boolean;
  overrideReason?: string;
  ai: AiTriageOutput;
  deterministicChecks: DeterministicRuleResult[];
  telemetry: TelemetryMetrics;
  auditReceipt: {
    decisionHash: string;
    timestampUtc: string;
    engineVersion: string;
  };
}
