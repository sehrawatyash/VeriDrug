"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Database, Search } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface DiseaseItem {
  id: number;
  mondo_id?: string | null;
  doid_id?: string | null;
  name: string;
  canonical_name: string;
  category: string;
  description?: string | null;
  pathophysiology_summary?: string | null;
  verification_status: string;
  synonyms: string[];
}

interface WorkflowData {
  disease: DiseaseItem;
  pathways: Array<{ id: number; stable_id: string; name: string; source_db: string; category: string }>;
  genes: Array<{ id: number; symbol: string; name: string; association_score?: number }>;
  targets: Array<{ id: number; chembl_target_id?: string; symbol: string; name: string; uniprot_id?: string; validation_tier: string; tractability_score?: number }>;
  compounds: Array<{ id: number; chembl_id?: string; name: string; canonical_smiles: string; pchembl_value?: number; qed_score?: number }>;
  drugs: Array<{ id: number; name: string; clinical_phase: number; approval_status: string; mechanism_of_action?: string }>;
}

export default function DiseasesPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { data: diseases, isLoading, error } = useQuery({
    queryKey: ["diseases", query],
    queryFn: () => apiFetch<DiseaseItem[]>(`/diseases?q=${encodeURIComponent(query)}`),
  });

  const activeId = selectedId ?? diseases?.[0]?.id ?? null;

  const { data: workflow, isLoading: wfLoading } = useQuery({
    queryKey: ["disease-workflow", activeId],
    queryFn: () => apiFetch<WorkflowData>(`/diseases/${activeId}/workflow`),
    enabled: activeId !== null,
  });

  const seedMut = useMutation({
    mutationFn: () => apiFetch("/diseases/seed-baseline", { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["diseases"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  return (
    <AppShell
      title="Disease Intelligence"
      subtitle="Ontology resolution (MONDO / DOID), synonym matching, and integrated disease-to-candidate overview"
      actions={
        <Button size="sm" variant="outline" onClick={() => seedMut.mutate()} disabled={seedMut.isPending}>
          <Database className="h-4 w-4" />
          {seedMut.isPending ? "Seeding..." : "Seed Verified Baseline"}
        </Button>
      }
    >
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 pt-5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search disease name, synonym (e.g. TB, NSCLC, CML), MONDO or DOID ID..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Link href="/unfamiliar-disease">
            <Button variant="secondary" size="md">
              Investigate Unfamiliar Disease
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={isLoading}
        error={error as Error | null}
        isEmpty={!diseases || diseases.length === 0}
        emptyTitle="No matching local diseases found"
        emptyDescription="Click 'Seed Verified Baseline' above or launch 'Investigate Unfamiliar Disease' to query external MONDO/UniProt/ChEMBL sources."
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3">
            {diseases?.map((d) => (
              <button
                key={d.id}
                onClick={() => setSelectedId(d.id)}
                className={`w-full rounded-xl border p-4 text-left transition ${
                  activeId === d.id
                    ? "border-teal-500 bg-teal-50/40 shadow-sm"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-sm font-semibold text-slate-900">{d.name}</span>
                  <Badge variant="indigo">{d.mondo_id || "Custom"}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">{d.category} · {d.doid_id}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {d.synonyms.slice(0, 4).map((s) => (
                    <Badge key={s} variant="neutral">{s}</Badge>
                  ))}
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-2">
            <StateWrapper isLoading={wfLoading} isEmpty={!workflow}>
              {workflow && (
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{workflow.disease.name}</CardTitle>
                        <CardDescription>
                          {workflow.disease.mondo_id} · {workflow.disease.doid_id} · Synonyms: {workflow.disease.synonyms.join(", ")}
                        </CardDescription>
                      </div>
                      <EvidenceBadge category={workflow.disease.verification_status === "verified" ? "literature_supported" : "ai_hypothesis"} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5 text-xs text-slate-700">
                    <div>
                      <p className="font-semibold text-slate-900">Disease Overview</p>
                      <p className="mt-1 leading-relaxed">{workflow.disease.description}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">Pathophysiology Summary</p>
                      <p className="mt-1 leading-relaxed">{workflow.disease.pathophysiology_summary}</p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-200 p-3">
                        <p className="font-semibold text-slate-900">Pathways ({workflow.pathways.length})</p>
                        <ul className="mt-2 space-y-1">
                          {workflow.pathways.map((p) => (
                            <li key={p.id} className="truncate text-slate-600">
                              <span className="font-mono text-[11px] text-indigo-700">{p.stable_id}</span> {p.name}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-slate-200 p-3">
                        <p className="font-semibold text-slate-900">Therapeutic Targets ({workflow.targets.length})</p>
                        <ul className="mt-2 space-y-1">
                          {workflow.targets.map((t) => (
                            <li key={t.id} className="truncate text-slate-600">
                              <strong>{t.symbol}</strong> ({t.uniprot_id})
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-slate-200 p-3">
                        <p className="font-semibold text-slate-900">Associated Drugs ({workflow.drugs.length})</p>
                        <ul className="mt-2 space-y-1">
                          {workflow.drugs.map((dr) => (
                            <li key={dr.id} className="truncate text-slate-600">
                              <strong>{dr.name}</strong> (Phase {dr.clinical_phase})
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2">
                      <Link href="/pathophysiology"><Button size="sm" variant="outline">Pathophysiology</Button></Link>
                      <Link href="/pathways"><Button size="sm" variant="outline">Pathways</Button></Link>
                      <Link href="/targets"><Button size="sm" variant="outline">Targets</Button></Link>
                      <Link href="/dti-prediction"><Button size="sm">Run DTI Prediction</Button></Link>
                      <Link href="/reports"><Button size="sm" variant="secondary">Generate Report</Button></Link>
                    </div>
                  </CardContent>
                </Card>
              )}
            </StateWrapper>
          </div>
        </div>
      </StateWrapper>
    </AppShell>
  );
}
