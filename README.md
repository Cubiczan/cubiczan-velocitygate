# Cubiczan VelocityGate — Ultra-Fast Governed AP & Supply-Chain Exception Triage

**Fireworks Ultra-Fast Buildathon (Dec 14–20, 2026) · Startup Track · Open-Weight Only**

VelocityGate is a production-ready corporate finance and supply-chain AP exception triage workbench built by [Cubiczan LLC](https://www.cubiczan.com). It pairs **Fireworks Ultra-Fast open-weight inference** (`accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast`, `accounts/fireworks/models/deepseek-v4p1-flash-1214`, and `accounts/fireworks/routers/kimi-k3-fast`) with a **deterministic corporate finance policy engine** so CFOs and controllers can gate payment runs in sub-second real time without letting an LLM override hard financial controls.

## Why VelocityGate?
Enterprise AP and supply-chain teams hold thousands of blocked invoices every week—bank-change BEC fraud attempts, critical-mineral tariff surcharges, split-PO threshold evasion, duplicate SaaS invoices, and partial goods receipts. Conventional 10–20 second LLM calls are too slow for live ERP payment-run gates.

VelocityGate solves this with:
1. **Sub-Second Open-Weight Triage:** Streams structured risk scoring, executive summaries, recommended controller actions, and human-reviewable vendor escalation drafts via Fireworks Ultra-Fast open-weight routers.
2. **Live Ultra-Fast vs. Standard Race:** Runs the exact same invoice prompt simultaneously against `deepseek-v4p1-flash-1214-ultrafast` and `deepseek-v4p1-flash-1214` (standard), reporting live TTFT, end-to-end latency (ms), throughput (tok/s), and exact speedup multiplier.
3. **Deterministic Policy Guardrails (`POL-001`–`POL-005`):** Independently enforces duplicate-ledger checks, vendor-master bank-change BEC holds, ±2% 3-way PO price tolerance, GRN completeness, and $25K CFO dual-signoff / split-PO structuring rules—emitting a SHA-256 cryptographic decision receipt (`vg_...`) and exportable JSON audit trail.
4. **Parallel Queue Burst:** Triages an entire 6-invoice enterprise exception queue concurrently in ~1–2 seconds wall time.

## Architecture
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Policy & Audit Layer:** `src/lib/policy-engine.ts` (deterministic financial controls + SHA-256 audit hashing)
- **Fireworks Inference Client:** `src/lib/fireworks.ts` (streaming SSE client with live TTFT & token/sec telemetry)
- **API Routes:**
  - `GET /api/health` — Service & model configuration status
  - `POST /api/triage` — Single-invoice governed triage with deterministic override enforcement
  - `POST /api/race` — Parallel side-by-side Ultra-Fast vs. Standard benchmark

## Local Setup
```bash
npm install
export FIREWORKS_API_KEY="your_fireworks_key"
npm run dev
```
Open `http://localhost:3099`.

## Built With Fireworks Nexus
Developed for the Startup Track (Open-Weight Only) using OpenCode connected to Fireworks Nexus Auto (open-weight models only).
