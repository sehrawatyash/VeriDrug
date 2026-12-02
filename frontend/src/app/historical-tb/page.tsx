"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, CheckCircle2, Play, Search, ShieldAlert } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface HistStatusResp {
  cutoff_date: string;
  total_records: number;
  permitted_records: number;
  excluded_post_cutoff_records: number;
  excluded_audit_summary: Array<{
    record_key: string;
    publication_date: string;
    exclusion_reason: string;
  }>;
  benchmarks: Array<{ benchmark_id: string; question: string }>;
  recent_evaluations: Array<{
    id: number;
    benchmark_id: string;
    cutoff_date: string;
    factual_coverage: number;
    evidence_retrieval_rate: number;
    excluded_post_cutoff_count: number;
    post_cutoff_leakage_detected: boolean;
    evaluated_at: string;
  }>;
}

interface HistQueryResp {
  cutoff_date: string;
  query: string;
  permitted_count: number;
  excluded_post_cutoff_count: number;
  missing_notice?: string | null;
  records: Array<{
    record_key: string;
    title: string;
    entity_type: string;
    summary: string;
    source_name: string;
    stable_identifier: string;
    publication_date: string;
    source_version: string;
  }>;
}

interface HistEvalOut {
  evaluation_id: number;
  benchmark_id: string;
  question: string;
  cutoff_date: string;
  permitted_records_used: number;
  excluded_post_cutoff_count: number;
  factual_coverage: number;
  evidence_retrieval_rate: number;
  post_cutoff_leakage_detected: boolean;
  missing_information_items: string[];
}

export default function HistoricalTbPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [benchmarkId, setBenchmarkId] = useState("tb_pre2000_firstline_targets");

  const { data: statusData, isLoading: sLoading } = useQuery({
    queryKey: ["historical-tb-status"],
    queryFn: () => apiFetch<HistStatusResp>("/historical-tb/status"),
  });

  const { data: queryData, isLoading: qLoading, error: qError } = useQuery({
    queryKey: ["historical-tb-query", query],
    queryFn: () => apiFetch<HistQueryResp>(`/historical-tb/query?q=${encodeURIComponent(query)}`),
  });

  const evalMut = useMutation({
    mutationFn: () =>
      apiFetch<HistEvalOut>("/historical-tb/evaluate", {
        method: "POST",
        body: JSON.stringify({ benchmark_id: benchmarkId }),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["historical-tb-status"] }),
  });

  return (
    <AppShell
      title="Historical Tuberculosis Evaluation"
      subtitle="Isolated temporal knowledge-cutoff experiment preventing post-1999 discoveries from entering historical answers"
    >
      {/* Prominent Cutoff Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-indigo-300 bg-indigo-50 px-5 py-4 text-indigo-950">
        <div className="flex items-start gap-3">
          <CalendarOff className="mt-0.5 h-6 w-6 shrink-0 text-indigo-700" />
          <div>
            <p className="text-sm font-bold">
              STRICT INFORMATION CUTOFF: 31 DECEMBER 1999 ({statusData?.cutoff_date || "1999-12-31"})
            </p>
            <p className="mt-0.5 text-xs text-indigo-800">
              Enforced at ingestion AND SQL retrieval layers. Isolated from modern Tuberculosis discovery records; hidden answer keys never leave the server evaluation service.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Badge variant="emerald">Permitted ≤1999: {statusData?.permitted_records ?? 0}</Badge>
          <Badge variant="rose">Excluded &gt;1999: {statusData?.excluded_post_cutoff_records ?? 0}</Badge>
        </div>
      </div>

      {/* Isolated Benchmark Evaluation Runner */}
      <Card>
        <CardHeader>
          <CardTitle>Run Isolated Cutoff Benchmark Evaluation</CardTitle>
          <CardDescription>
            Measures factual coverage, evidence retrieval rate, missing information detection, and zero post-cutoff leakage
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Select
              className="flex-1 min-w-[260px]"
              value={benchmarkId}
              onChange={(e) => setBenchmarkId(e.target.value)}
            >
              {statusData?.benchmarks.map((b) => (
                <option key={b.benchmark_id} value={b.benchmark_id}>
                  {b.benchmark_id} — {b.question}
                </option>
              ))}
            </Select>
            <Button onClick={() => evalMut.mutate()} disabled={evalMut.isPending}>
              <Play className="h-4 w-4" />
              {evalMut.isPending ? "Evaluating..." : "Run Evaluation"}
            </Button>
          </div>

          {evalMut.data && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-emerald-950">
                  Evaluation #{evalMut.data.evaluation_id} ({evalMut.data.benchmark_id})
                </span>
                <Badge variant={evalMut.data.post_cutoff_leakage_detected ? "rose" : "emerald"}>
                  {evalMut.data.post_cutoff_leakage_detected
                    ? "LEAKAGE DETECTED"
                    : "0% Post-1999 Leakage Verified"}
                </Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div><p className="text-slate-500">Factual Coverage</p><p className="text-base font-bold">{(evalMut.data.factual_coverage * 100).toFixed(1)}%</p></div>
                <div><p className="text-slate-500">Evidence Retrieval Rate</p><p className="text-base font-bold">{(evalMut.data.evidence_retrieval_rate * 100).toFixed(1)}%</p></div>
                <div><p className="text-slate-500">Permitted Records Used</p><p className="text-base font-bold">{evalMut.data.permitted_records_used}</p></div>
                <div><p className="text-slate-500">Quarantined Post-1999</p><p className="text-base font-bold">{evalMut.data.excluded_post_cutoff_count}</p></div>
              </div>
              {evalMut.data.missing_information_items.length > 0 && (
                <div className="rounded bg-white/80 p-2.5 text-amber-900">
                  <strong>Missing Information Report:</strong> {evalMut.data.missing_information_items.join(" ")}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pre-2000 Query Explorer */}
      <Card>
        <CardHeader>
          <CardTitle>Query Pre-2000 Historical TB Knowledge Store</CardTitle>
          <CardDescription>
            Try searching &ldquo;isoniazid&rdquo; or &ldquo;rpoB&rdquo; (permitted) vs. &ldquo;bedaquiline&rdquo;, &ldquo;delamanid&rdquo;, or &ldquo;pretomanid&rdquo; (blocked post-1999!)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search pre-2000 TB records..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <StateWrapper isLoading={sLoading || qLoading} error={qError as Error | null} isEmpty={!queryData}>
            {queryData && (
              <div className="space-y-3">
                {queryData.missing_notice && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>{queryData.missing_notice}</span>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  {queryData.records.map((r) => (
                    <div key={r.record_key} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="emerald">Pub: {r.publication_date}</Badge>
                        <span className="font-mono text-[11px] text-slate-500">{r.stable_identifier}</span>
                      </div>
                      <p className="mt-2 font-semibold text-slate-900">{r.title}</p>
                      <p className="mt-1 text-slate-600">{r.summary}</p>
                      <p className="mt-1.5 text-[11px] text-slate-400">{r.source_version}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </StateWrapper>
        </CardContent>
      </Card>

      {/* Excluded Quarantine Audit Log */}
      {statusData && (
        <Card>
          <CardHeader>
            <CardTitle>Quarantined Post-1999 Records (Excluded From Retrieval)</CardTitle>
            <CardDescription>Stored strictly for temporal audit verification; blocked from query answers</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {statusData.excluded_audit_summary.map((ex) => (
              <div key={ex.record_key} className="flex flex-wrap items-center justify-between gap-2 rounded border border-rose-200 bg-rose-50/50 p-2.5">
                <span className="font-mono font-semibold text-rose-900">{ex.record_key}</span>
                <span className="text-rose-800">{ex.exclusion_reason}</span>
              </div>
            ))}
            {statusData.recent_evaluations.length > 0 && (
              <div className="pt-3">
                <p className="font-semibold text-slate-800 mb-2">Recent Evaluation History</p>
                {statusData.recent_evaluations.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-1.5">
                    <span><CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-600" /> {ev.benchmark_id}</span>
                    <span>Coverage {(ev.factual_coverage * 100).toFixed(0)}% · Retrieval {(ev.evidence_retrieval_rate * 100).toFixed(0)}% · Leakage: {String(ev.post_cutoff_leakage_detected)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </AppShell>
  );
}
