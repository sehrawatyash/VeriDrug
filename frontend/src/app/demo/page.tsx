"use client";

import React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, PlayCircle, Sparkles } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface DemoOverview {
  initialized: boolean;
  modern_tb_example?: { id: number; name: string; mondo_id: string } | null;
  modern_nsclc_example?: { id: number; name: string; mondo_id: string } | null;
  evaluated_models_count: number;
  rubric_alignment: Array<{
    criterion: string;
    implementation: string;
    route: string;
  }>;
}

export default function DemoPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["demo-overview"],
    queryFn: () => apiFetch<DemoOverview>("/demo/overview"),
  });

  const initMut = useMutation({
    mutationFn: () => apiFetch("/demo/initialize", { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["demo-overview"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void qc.invalidateQueries({ queryKey: ["diseases"] });
      void qc.invalidateQueries({ queryKey: ["ml-models"] });
    },
  });

  return (
    <AppShell
      title="Presentation & Academic Rubric Evaluation Mode"
      subtitle="Interactive end-to-end showcase for Tuberculosis, modern NSCLC kinase discovery, DTI ML benchmarks, Knowledge Graph, and Historical ≤1999 TB cutoff"
      actions={
        <Button size="sm" onClick={() => initMut.mutate()} disabled={initMut.isPending}>
          <PlayCircle className="h-4 w-4" />
          {initMut.isPending ? "Initializing Demo..." : "Initialize Complete Demo"}
        </Button>
      }
    >
      {initMut.isSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          Demo workspace initialized: baseline diseases, targets, ChEMBL-trained ML models, DTI predictions, Historical TB cutoff evaluation, and reports are live.
        </div>
      )}

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Card className="border-teal-200">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>1. Modern TB Walkthrough</CardTitle>
                    <Badge variant="teal">MONDO:0018076</Badge>
                  </div>
                  <CardDescription>Modern M. tuberculosis targets (inhA, rpoB, dprE1, pknB) & approved drugs</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-slate-600">
                  <p>Strictly separated from pre-2000 Historical TB Evaluation.</p>
                  <Link href="/diseases">
                    <Button size="sm" className="w-full">
                      Open Disease Walkthrough <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>

              <Card className="border-indigo-200">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>2. Modern NSCLC Example</CardTitle>
                    <Badge variant="indigo">MONDO:0005233</Badge>
                  </div>
                  <CardDescription>Oncology RTK signaling (EGFR, ALK, BRAF) with 1st–3rd gen TKIs</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-slate-600">
                  <p>Inspect EGFR pathways, target validation, and Gefitinib/Osimertinib ranking.</p>
                  <Link href="/ranking">
                    <Button size="sm" variant="secondary" className="w-full">
                      View Candidate Ranking <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>

              <Card className="border-amber-200">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>3. Historical TB Cutoff Demo</CardTitle>
                    <Badge variant="rose">≤ 1999-12-31</Badge>
                  </div>
                  <CardDescription>Verify bedaquiline/delamanid/pretomanid/DprE1 quarantine & 0% leakage</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-slate-600">
                  <p>Isolated corpus, SQL cutoff guard, and hidden server-side answer keys.</p>
                  <Link href="/historical-tb">
                    <Button size="sm" variant="outline" className="w-full">
                      Launch Cutoff Evaluation <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              {[
                { label: "Live DTI Prediction", href: "/dti-prediction", desc: "XGBoost + AD check" },
                { label: "ML Benchmark Suite", href: "/ml-evaluation", desc: `${data.evaluated_models_count} trained models` },
                { label: "Knowledge Graph", href: "/knowledge-graph", desc: "Provenance-typed edges" },
                { label: "Scientific Reports", href: "/reports", desc: "PDF / HTML / MD / JSON" },
              ].map((card) => (
                <Link key={card.href} href={card.href}>
                  <Card className="h-full transition hover:border-teal-400">
                    <CardContent className="pt-5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-slate-900">{card.label}</p>
                        <Sparkles className="h-4 w-4 text-teal-700" />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{card.desc}</p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Academic Evaluation Rubric Coverage Matrix</CardTitle>
                <CardDescription>Direct traceability from rubric criteria to implemented VeriDrug features</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4">Rubric Criterion</th>
                      <th className="py-2 pr-4">VeriDrug Implementation</th>
                      <th className="py-2">Live Route</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rubric_alignment.map((r) => (
                      <tr key={r.criterion} className="border-b border-slate-100">
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">{r.criterion}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{r.implementation}</td>
                        <td className="py-2.5">
                          <Link href={r.route} className="font-mono text-teal-700 hover:underline">
                            {r.route}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
