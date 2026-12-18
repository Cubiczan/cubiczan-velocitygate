import { AiTriageOutput, DeterministicRuleResult, InvoiceCase, MODEL_PROFILES, ModelProfileId, TelemetryMetrics } from "./types";

const FIREWORKS_ENDPOINT = "https://api.fireworks.ai/inference/v1/chat/completions";

function buildPrompt(c: InvoiceCase, checks: DeterministicRuleResult[]): string {
  return `You are Cubiczan VelocityGate, a governed corporate finance & supply-chain AP exception triage engine.
Analyze the invoice exception below and return ONLY compact valid JSON matching the exact schema. Keep strings concise (1-2 sentences max per field).

INVOICE RECORD:
- Invoice #: ${c.invoiceNumber}
- Vendor: ${c.vendorName} (${c.vendorCountry}, Verified: ${c.vendorVerified})
- PO #: ${c.poNumber} | PO Amount: $${c.poAmountUsd} | Invoice Amount: $${c.invoiceAmountUsd} ${c.currency}
- GRN Received: ${c.grnReceivedPct}%
- Bank Account Changed: ${c.bankAccountChanged} ${c.bankChangeDetails ? "(" + c.bankChangeDetails + ")" : ""}
- Prior Paid Invoices: ${c.priorPaidInvoiceIds.join(", ") || "None"}
- Same-Vendor POs Last 7 Days: $${c.relatedPosLast7DaysUsd}
- Line Items: ${c.lineItems.join(" | ")}
- Supplier Note: ${c.supplierNote}
- ERP Context: ${c.erpContext}

DETERMINISTIC POLICY ENGINE SIGNALS:
${checks.map((ck) => `- [${ck.ruleId}] ${ck.name}: ${ck.status} — ${ck.detail}`).join("\n")}

REQUIRED JSON SCHEMA:
{
  "decision": "AUTO_APPROVE" | "HOLD_FOR_CFO" | "BLOCK_FRAUD" | "REQUEST_CREDIT_MEMO",
  "risk_score": <integer 0-100>,
  "confidence": <number 0.0-1.0>,
  "exception_type": "<3-6 word classification>",
  "executive_summary": "<1-2 crisp sentences for the CFO with exact dollar figures>",
  "policy_citations": ["<POL-xxx rule IDs triggered>"],
  "recommended_actions": ["<action 1>", "<action 2>", "<action 3>"],
  "vendor_email_draft": "<concise 2-sentence vendor or internal escalation message>"
}`;
}

function parseAiJson(raw: string): AiTriageOutput {
  const cleaned = raw
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(slice);
  const validDecisions = new Set(["AUTO_APPROVE", "HOLD_FOR_CFO", "BLOCK_FRAUD", "REQUEST_CREDIT_MEMO"]);
  return {
    decision: validDecisions.has(parsed.decision) ? parsed.decision : "HOLD_FOR_CFO",
    risk_score: Math.max(0, Math.min(100, Number(parsed.risk_score) || 50)),
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.9)),
    exception_type: String(parsed.exception_type || "AP Policy Exception"),
    executive_summary: String(parsed.executive_summary || "Exception triaged by VelocityGate."),
    policy_citations: Array.isArray(parsed.policy_citations) ? parsed.policy_citations.map(String) : [],
    recommended_actions: Array.isArray(parsed.recommended_actions) ? parsed.recommended_actions.map(String) : [],
    vendor_email_draft: String(parsed.vendor_email_draft || ""),
  };
}

export async function runFireworksTriage(
  invoiceCase: InvoiceCase,
  checks: DeterministicRuleResult[],
  profileId: ModelProfileId,
  onDelta?: (delta: string, elapsedMs: number) => void
): Promise<{ ai: AiTriageOutput; telemetry: TelemetryMetrics; rawText: string }> {
  const apiKey = process.env.FIREWORKS_API_KEY;
  if (!apiKey) {
    throw new Error("FIREWORKS_API_KEY is not configured on the server.");
  }

  const profile = MODEL_PROFILES[profileId] || MODEL_PROFILES.ultrafast;
  const prompt = buildPrompt(invoiceCase, checks);

  const t0 = performance.now();
  const resp = await fetch(FIREWORKS_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: profile.modelId,
      messages: [
        {
          role: "system",
          content: "You are a strict corporate finance governance engine. Output compact, valid JSON only.",
        },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
      temperature: 0.1,
      max_tokens: 1400,
      stream: true,
      stream_options: { include_usage: true },
    }),
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => "Unknown error");
    throw new Error(`Fireworks API error (${resp.status}): ${errText.slice(0, 240)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullContent = "";
  let ttftMs = 0;
  let promptTokens = 0;
  let completionTokens = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const chunk = JSON.parse(payload);
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens || promptTokens;
          completionTokens = chunk.usage.completion_tokens || completionTokens;
        }
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          if (ttftMs === 0) {
            ttftMs = Math.round(performance.now() - t0);
          }
          fullContent += delta;
          if (onDelta) {
            onDelta(delta, Math.round(performance.now() - t0));
          }
        }
      } catch {
        // Ignore partial SSE JSON chunks
      }
    }
  }

  const totalMs = Math.max(1, Math.round(performance.now() - t0));
  if (ttftMs === 0) ttftMs = totalMs;
  if (completionTokens === 0 && fullContent.length > 0) {
    completionTokens = Math.max(1, Math.round(fullContent.length / 4));
  }
  const genSeconds = Math.max(0.01, (totalMs - ttftMs * 0.5) / 1000);
  const tokensPerSec = Math.round(completionTokens / genSeconds);

  const ai = parseAiJson(fullContent);
  return {
    ai,
    rawText: fullContent,
    telemetry: {
      modelId: profile.modelId,
      profileId: profile.id,
      ttftMs,
      totalMs,
      promptTokens,
      completionTokens,
      tokensPerSec,
    },
  };
}
