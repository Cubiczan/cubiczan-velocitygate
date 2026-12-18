import { NextRequest, NextResponse } from "next/server";
import { runFireworksTriage } from "@/lib/fireworks";
import { computeAuditReceipt, runDeterministicPolicyChecks } from "@/lib/policy-engine";
import { InvoiceCase, TriageDecision, TriageResult } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function resolveDecision(
  aiDecision: TriageDecision,
  hardBlockDecision: TriageDecision | null,
  hardBlockReason?: string
) {
  if (!hardBlockDecision) return { finalDecision: aiDecision, policyOverrodeAi: false };
  const severity: Record<TriageDecision, number> = {
    AUTO_APPROVE: 0,
    REQUEST_CREDIT_MEMO: 1,
    HOLD_FOR_CFO: 2,
    BLOCK_FRAUD: 3,
  };
  if (severity[aiDecision] < severity[hardBlockDecision]) {
    return { finalDecision: hardBlockDecision, policyOverrodeAi: true, overrideReason: hardBlockReason };
  }
  return { finalDecision: aiDecision, policyOverrodeAi: false };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const invoiceCase = body.invoiceCase as InvoiceCase | undefined;
    if (!invoiceCase || !invoiceCase.invoiceNumber) {
      return NextResponse.json({ error: "Missing valid invoiceCase payload." }, { status: 400 });
    }

    const { checks, hardBlockDecision, hardBlockReason } = runDeterministicPolicyChecks(invoiceCase);

    const [ultraRun, stdRun] = await Promise.all([
      runFireworksTriage(invoiceCase, checks, "ultrafast"),
      runFireworksTriage(invoiceCase, checks, "standard"),
    ]);

    const ts = new Date().toISOString();
    const buildResult = (run: typeof ultraRun): TriageResult => {
      const resolved = resolveDecision(run.ai.decision, hardBlockDecision, hardBlockReason);
      return {
        caseId: invoiceCase.id,
        invoiceNumber: invoiceCase.invoiceNumber,
        ...resolved,
        ai: run.ai,
        deterministicChecks: checks,
        telemetry: run.telemetry,
        auditReceipt: computeAuditReceipt({
          caseId: invoiceCase.id,
          invoiceNumber: invoiceCase.invoiceNumber,
          finalDecision: resolved.finalDecision,
          modelId: run.telemetry.modelId,
          timestampUtc: ts,
        }),
      };
    };

    const ultrafast = buildResult(ultraRun);
    const standard = buildResult(stdRun);
    const speedup = Number((standard.telemetry.totalMs / Math.max(1, ultrafast.telemetry.totalMs)).toFixed(2));
    const savedMs = standard.telemetry.totalMs - ultrafast.telemetry.totalMs;

    return NextResponse.json({
      ultrafast,
      standard,
      speedup,
      savedMs,
      decisionsMatch: ultrafast.finalDecision === standard.finalDecision,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Race failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
