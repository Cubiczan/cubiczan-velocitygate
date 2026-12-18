"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Flame,
  Gauge,
  Layers,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { PRESET_CASES } from "@/lib/presets";
import {
  InvoiceCase,
  MODEL_PROFILES,
  ModelProfileId,
  TriageDecision,
  TriageResult,
} from "@/lib/types";

interface RaceResponse {
  ultrafast: TriageResult;
  standard: TriageResult;
  speedup: number;
  savedMs: number;
  decisionsMatch: boolean;
}

const DECISION_STYLES: Record<
  TriageDecision,
  { label: string; bg: string; border: string; text: string; icon: React.ReactNode }
> = {
  AUTO_APPROVE: {
    label: "AUTO-APPROVE FAST LANE",
    bg: "bg-emerald-500/15",
    border: "border-emerald-500/40",
    text: "text-emerald-300",
    icon: <CheckCircle2 className="h-5 w-5 text-emerald-400" />,
  },
  HOLD_FOR_CFO: {
    label: "HOLD FOR CFO DUAL-SIGNOFF",
    bg: "bg-amber-500/15",
    border: "border-amber-500/40",
    text: "text-amber-300",
    icon: <Lock className="h-5 w-5 text-amber-400" />,
  },
  BLOCK_FRAUD: {
    label: "HARD BLOCK — FRAUD / DUPLICATE",
    bg: "bg-rose-500/15",
    border: "border-rose-500/40",
    text: "text-rose-300",
    icon: <ShieldAlert className="h-5 w-5 text-rose-400" />,
  },
  REQUEST_CREDIT_MEMO: {
    label: "HOLD — REQUEST CREDIT MEMO",
    bg: "bg-orange-500/15",
    border: "border-orange-500/40",
    text: "text-orange-300",
    icon: <AlertTriangle className="h-5 w-5 text-orange-400" />,
  },
};

export default function VelocityGateApp() {
  const [cases, setCases] = useState<InvoiceCase[]>(PRESET_CASES);
  const [selectedId, setSelectedId] = useState<string>(PRESET_CASES[0].id);
  const [profileId, setProfileId] = useState<ModelProfileId>("ultrafast");
  const [editMode, setEditMode] = useState(false);

  const [resultsByCase, setResultsByCase] = useState<Record<string, TriageResult>>({});
  const [auditLog, setAuditLog] = useState<TriageResult[]>([]);
  const [raceData, setRaceData] = useState<RaceResponse | null>(null);

  const [loadingSingle, setLoadingSingle] = useState(false);
  const [loadingRace, setLoadingRace] = useState(false);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [batchSummary, setBatchSummary] = useState<{ count: number; wallMs: number; avgTokSec: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === selectedId) || cases[0],
    [cases, selectedId]
  );
  const activeResult = resultsByCase[activeCase.id] || null;

  const updateActiveCase = (patch: Partial<InvoiceCase>) => {
    setCases((prev) => prev.map((c) => (c.id === activeCase.id ? { ...c, ...patch } : c)));
  };

  async function runSingleTriage(targetCase: InvoiceCase = activeCase) {
    setError(null);
    setLoadingSingle(true);
    setRaceData(null);
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceCase: targetCase, profileId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Triage request failed");
      setResultsByCase((prev) => ({ ...prev, [targetCase.id]: data }));
      setAuditLog((prev) => [data, ...prev].slice(0, 50));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoadingSingle(false);
    }
  }

  async function runRace() {
    setError(null);
    setLoadingRace(true);
    setRaceData(null);
    try {
      const res = await fetch("/api/race", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceCase: activeCase }),
      });
      const data: RaceResponse & { error?: string } = await res.json();
      if (!res.ok) throw new Error(data.error || "Race failed");
      setRaceData(data);
      setResultsByCase((prev) => ({ ...prev, [activeCase.id]: data.ultrafast }));
      setAuditLog((prev) => [data.ultrafast, data.standard, ...prev].slice(0, 50));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoadingRace(false);
    }
  }

  async function runParallelBatch() {
    setError(null);
    setLoadingBatch(true);
    setBatchSummary(null);
    setRaceData(null);
    const t0 = performance.now();
    try {
      const responses = await Promise.all(
        cases.map(async (c) => {
          const res = await fetch("/api/triage", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ invoiceCase: c, profileId: "ultrafast" }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || `Failed on ${c.invoiceNumber}`);
          return data as TriageResult;
        })
      );
      const wallMs = Math.round(performance.now() - t0);
      const map: Record<string, TriageResult> = {};
      for (const r of responses) map[r.caseId] = r;
      setResultsByCase((prev) => ({ ...prev, ...map }));
      setAuditLog((prev) => [...responses.reverse(), ...prev].slice(0, 50));
      const avgTokSec = Math.round(
        responses.reduce((acc, r) => acc + r.telemetry.tokensPerSec, 0) / Math.max(1, responses.length)
      );
      setBatchSummary({ count: responses.length, wallMs, avgTokSec });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Batch triage failed");
    } finally {
      setLoadingBatch(false);
    }
  }

  function exportAuditJson() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAtUtc: new Date().toISOString(),
            platform: "Cubiczan VelocityGate",
            records: auditLog,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cubiczan-velocitygate-audit-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const varianceUsd = activeCase.invoiceAmountUsd - activeCase.poAmountUsd;
  const variancePct =
    activeCase.poAmountUsd > 0 ? ((varianceUsd / activeCase.poAmountUsd) * 100).toFixed(1) : "0.0";

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b14]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 ring-1 ring-emerald-500/40">
              <Zap className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  Cubiczan VelocityGate
                </h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  Fireworks Open-Weight
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Sub-Second Governed AP &amp; Supply-Chain Exception Triage · Deterministic Policy Layer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={runParallelBatch}
              disabled={loadingBatch || loadingSingle || loadingRace}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Layers className="h-3.5 w-3.5" />
              {loadingBatch ? "Triaging 6 Invoices..." : "Run 6-Invoice Parallel Burst"}
            </button>
            <button
              onClick={exportAuditJson}
              disabled={auditLog.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:text-white disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Audit JSON ({auditLog.length})
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Batch Banner */}
        {batchSummary && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-cyan-950/30 px-4 py-3 text-sm">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              <span className="font-medium text-cyan-100">
                Parallel Queue Burst Complete: {batchSummary.count} enterprise invoices triaged &amp; policy-gated in{" "}
                <strong className="font-mono text-cyan-300">{(batchSummary.wallMs / 1000).toFixed(2)}s</strong> wall time
              </span>
            </div>
            <span className="font-mono text-xs text-cyan-300">
              Avg throughput: {batchSummary.avgTokSec} tok/s · DeepSeek V4.1 Flash 1214 Ultra-Fast
            </span>
          </div>
        )}

        {error && (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Exception Queue */}
          <aside className="space-y-3 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                ERP Exception Queue ({cases.length})
              </h2>
              <span className="text-[11px] text-slate-500">Click to inspect</span>
            </div>

            <div className="space-y-2.5">
              {cases.map((c) => {
                const res = resultsByCase[c.id];
                const isSelected = c.id === activeCase.id;
                const dStyle = res ? DECISION_STYLES[res.finalDecision] : null;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedId(c.id);
                      setEditMode(false);
                      setRaceData(null);
                    }}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      isSelected
                        ? "border-emerald-500/60 bg-slate-900/90 shadow-lg shadow-emerald-950/30"
                        : "border-slate-800/80 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs text-slate-400">{c.invoiceNumber}</span>
                      <span className="font-mono text-xs font-semibold text-white tabular-nums">
                        ${c.invoiceAmountUsd.toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-100">{c.title}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{c.vendorName}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      {res && dStyle ? (
                        <>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${dStyle.bg} ${dStyle.border} ${dStyle.text}`}
                          >
                            {res.finalDecision.replaceAll("_", " ")}
                          </span>
                          <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
                            {res.telemetry.totalMs}ms · {res.telemetry.tokensPerSec} tok/s
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-500">Pending triage</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Column: Active Workbench */}
          <section className="space-y-5 lg:col-span-8">
            {/* Case Header + Controls */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                      {activeCase.invoiceNumber}
                    </span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                      {activeCase.poNumber}
                    </span>
                    <span className="text-xs text-slate-400">{activeCase.vendorCountry}</span>
                  </div>
                  <h2 className="mt-2 text-xl font-semibold text-white">{activeCase.vendorName}</h2>
                  <p className="text-sm text-slate-400">{activeCase.title}</p>
                </div>

                <button
                  onClick={() => setEditMode((v) => !v)}
                  className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  {editMode ? "Done Editing" : "Customize Payload"}
                </button>
              </div>

              {/* Financial Snapshot */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[11px] text-slate-400">Invoice Amount</div>
                  <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                    ${activeCase.invoiceAmountUsd.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[11px] text-slate-400">PO Authorized</div>
                  <div className="mt-1 font-mono text-base font-semibold text-slate-200 tabular-nums">
                    ${activeCase.poAmountUsd.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[11px] text-slate-400">Price Variance</div>
                  <div
                    className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                      Number(variancePct) > 2 ? "text-amber-400" : "text-emerald-400"
                    }`}
                  >
                    {varianceUsd >= 0 ? "+" : ""}
                    {variancePct}%
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[11px] text-slate-400">GRN / Bank Status</div>
                  <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-semibold">
                    <span className={activeCase.grnReceivedPct < 100 ? "text-amber-400" : "text-emerald-400"}>
                      {activeCase.grnReceivedPct}% GRN
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className={activeCase.bankAccountChanged ? "text-rose-400" : "text-slate-300"}>
                      {activeCase.bankAccountChanged ? "BANK SWAP" : "Verified"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Editable Payload Fields */}
              {editMode ? (
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-700/70 bg-slate-950/80 p-4 sm:grid-cols-2">
                  <label className="text-xs text-slate-300">
                    Invoice Amount (USD)
                    <input
                      type="number"
                      value={activeCase.invoiceAmountUsd}
                      onChange={(e) => updateActiveCase({ invoiceAmountUsd: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-white"
                    />
                  </label>
                  <label className="text-xs text-slate-300">
                    PO Amount (USD)
                    <input
                      type="number"
                      value={activeCase.poAmountUsd}
                      onChange={(e) => updateActiveCase({ poAmountUsd: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-white"
                    />
                  </label>
                  <label className="text-xs text-slate-300">
                    GRN Received (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={activeCase.grnReceivedPct}
                      onChange={(e) => updateActiveCase({ grnReceivedPct: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm text-white"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-5 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={activeCase.bankAccountChanged}
                      onChange={(e) => updateActiveCase({ bankAccountChanged: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-900"
                    />
                    Simulate Unverified Bank Account Swap (BEC Fraud)
                  </label>
                  <label className="text-xs text-slate-300 sm:col-span-2">
                    ERP &amp; Supplier Context
                    <textarea
                      rows={2}
                      value={activeCase.erpContext}
                      onChange={(e) => updateActiveCase({ erpContext: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
                    />
                  </label>
                </div>
              ) : (
                <div className="mt-4 space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5 text-xs text-slate-300">
                  <div>
                    <span className="font-semibold text-slate-400">Line Items: </span>
                    {activeCase.lineItems.join(" · ")}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-400">ERP Signal: </span>
                    {activeCase.erpContext}
                  </div>
                  {activeCase.bankChangeDetails && (
                    <div className="text-rose-300">
                      <span className="font-semibold text-rose-400">BEC Alert: </span>
                      {activeCase.bankChangeDetails}
                    </div>
                  )}
                </div>
              )}

              {/* Action Bar */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  {(Object.keys(MODEL_PROFILES) as ModelProfileId[]).map((id) => {
                    const p = MODEL_PROFILES[id];
                    const active = profileId === id;
                    return (
                      <button
                        key={id}
                        onClick={() => setProfileId(id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          active
                            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                            : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                        }`}
                      >
                        {p.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={runRace}
                    disabled={loadingRace || loadingSingle || loadingBatch}
                    className="inline-flex items-center gap-2 rounded-lg border border-orange-500/40 bg-orange-500/15 px-4 py-2 text-xs font-semibold text-orange-200 transition hover:bg-orange-500/25 disabled:opacity-50"
                  >
                    <Flame className="h-4 w-4 text-orange-400" />
                    {loadingRace ? "Racing..." : "Ultra-Fast vs. Standard Race"}
                  </button>
                  <button
                    onClick={() => runSingleTriage(activeCase)}
                    disabled={loadingSingle || loadingRace || loadingBatch}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {loadingSingle ? "Triaging..." : "Run Governed Triage"}
                  </button>
                </div>
              </div>
            </div>

            {/* Live Side-by-Side Race Comparison Card */}
            {raceData && (
              <div className="rounded-2xl border border-orange-500/35 bg-gradient-to-br from-orange-950/30 via-slate-900/90 to-slate-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Flame className="h-5 w-5 text-orange-400" />
                    <h3 className="text-sm font-semibold text-white">
                      Live Fireworks Open-Weight Latency Race (Identical Prompt &amp; Schema)
                    </h3>
                  </div>
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-bold text-emerald-300">
                    {raceData.speedup}× FASTER · Saved {raceData.savedMs}ms
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[
                    {
                      title: "DeepSeek V4.1 Flash 1214 (Ultra-Fast)",
                      res: raceData.ultrafast,
                      accent: "bg-emerald-400",
                      border: "border-emerald-500/40",
                    },
                    {
                      title: "DeepSeek V4.1 Flash 1214 (Standard)",
                      res: raceData.standard,
                      accent: "bg-slate-400",
                      border: "border-slate-700",
                    },
                  ].map((lane) => {
                    const maxMs = Math.max(
                      raceData.ultrafast.telemetry.totalMs,
                      raceData.standard.telemetry.totalMs,
                      1
                    );
                    const pct = Math.max(8, Math.round((lane.res.telemetry.totalMs / maxMs) * 100));
                    return (
                      <div key={lane.title} className={`rounded-xl border ${lane.border} bg-slate-950/70 p-4`}>
                        <div className="text-xs font-medium text-slate-300">{lane.title}</div>
                        <div className="mt-2 flex items-baseline justify-between">
                          <span className="font-mono text-2xl font-bold text-white tabular-nums">
                            {lane.res.telemetry.totalMs}ms
                          </span>
                          <span className="font-mono text-xs text-emerald-300 tabular-nums">
                            {lane.res.telemetry.tokensPerSec} tok/s
                          </span>
                        </div>
                        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div className={`h-full rounded-full ${lane.accent}`} style={{ width: `${pct}%` }} />
                        </div>
                        <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-400">
                          <span>TTFT: {lane.res.telemetry.ttftMs}ms</span>
                          <span>{lane.res.telemetry.completionTokens} tokens</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active Triage Result */}
            {activeResult ? (
              <div className="space-y-4">
                {/* Decision Banner + Telemetry */}
                {(() => {
                  const style = DECISION_STYLES[activeResult.finalDecision];
                  return (
                    <div className={`rounded-2xl border p-5 ${style.bg} ${style.border}`}>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5">{style.icon}</div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`text-sm font-bold tracking-wide ${style.text}`}>
                                {style.label}
                              </span>
                              <span className="rounded bg-slate-950/60 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                                Risk {activeResult.ai.risk_score}/100
                              </span>
                              <span className="rounded bg-slate-950/60 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                                Conf {(activeResult.ai.confidence * 100).toFixed(0)}%
                              </span>
                            </div>
                            <p className="mt-1.5 text-sm leading-relaxed text-slate-100">
                              {activeResult.ai.executive_summary}
                            </p>
                            {activeResult.policyOverrodeAi && (
                              <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/50 px-3 py-1.5 text-xs text-amber-200">
                                <strong>Deterministic Governance Override:</strong> {activeResult.overrideReason}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 font-mono text-xs text-slate-300 tabular-nums">
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <Gauge className="h-3.5 w-3.5" />
                            {activeResult.telemetry.tokensPerSec} tok/s
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {activeResult.telemetry.totalMs}ms (TTFT {activeResult.telemetry.ttftMs}ms)
                          </span>
                          <span className="text-[10px] text-slate-400">
                            Receipt: {activeResult.auditReceipt.decisionHash}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Deterministic Policy Checks + Actions */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Deterministic Policy Guardrails
                      </h3>
                    </div>
                    <div className="space-y-2">
                      {activeResult.deterministicChecks.map((ck) => (
                        <div
                          key={ck.ruleId}
                          className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-200">
                              {ck.ruleId} · {ck.name}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                ck.status === "PASS"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : ck.status === "WARN"
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-rose-500/15 text-rose-300"
                              }`}
                            >
                              {ck.status}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">{ck.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                      <div className="mb-2.5 flex items-center gap-2">
                        <Activity className="h-4 w-4 text-cyan-400" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Recommended Controller Actions
                        </h3>
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-200">
                        {activeResult.ai.recommended_actions.map((act, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-0.5 font-mono text-emerald-400">{idx + 1}.</span>
                            <span>{act}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                      <div className="mb-2 flex items-center gap-2">
                        <FileText className="h-4 w-4 text-slate-400" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Draft Vendor / Escalation Notice (Human-Approved Send)
                        </h3>
                      </div>
                      <p className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-300">
                        {activeResult.ai.vendor_email_draft}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 px-6 py-12 text-center">
                <Zap className="h-8 w-8 text-emerald-400/70" />
                <h3 className="mt-3 text-sm font-semibold text-white">
                  Ready for Sub-Second Governed Triage
                </h3>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  Click <strong>Run Governed Triage</strong> to evaluate this invoice with Fireworks open-weight
                  inference + deterministic finance rules, or run the{" "}
                  <strong>Ultra-Fast vs. Standard Race</strong> to benchmark live latency.
                </p>
              </div>
            )}

            {/* Session Audit Log */}
            {auditLog.length > 0 && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Cryptographic Decision Audit Trail ({auditLog.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="pb-2 pr-3">Invoice</th>
                        <th className="pb-2 pr-3">Decision</th>
                        <th className="pb-2 pr-3">Model</th>
                        <th className="pb-2 pr-3">Latency</th>
                        <th className="pb-2 pr-3">Speed</th>
                        <th className="pb-2">SHA-256 Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-slate-300">
                      {auditLog.slice(0, 10).map((row, idx) => (
                        <tr key={`${row.auditReceipt.decisionHash}-${idx}`}>
                          <td className="py-2 pr-3">{row.invoiceNumber}</td>
                          <td className="py-2 pr-3 font-semibold">{row.finalDecision}</td>
                          <td className="py-2 pr-3 text-slate-400">{row.telemetry.profileId}</td>
                          <td className="py-2 pr-3 tabular-nums">{row.telemetry.totalMs}ms</td>
                          <td className="py-2 pr-3 text-emerald-400 tabular-nums">
                            {row.telemetry.tokensPerSec} tok/s
                          </td>
                          <td className="py-2 text-slate-500">{row.auditReceipt.decisionHash}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
