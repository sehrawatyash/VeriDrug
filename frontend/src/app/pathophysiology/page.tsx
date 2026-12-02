"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface DiseaseOpt {
  id: number;
  name: string;
  mondo_id?: string;
}

interface WorkflowResp {
  disease: { name: string; mondo_id?: string; pathophysiology_summary?: string; epidemiology_notes?: string; description?: string };
  genes: Array<{ id: number; symbol: string; name: string; summary?: string; association_score?: number; evidence_category: string; source_ref: string }>;
  pathways: Array<{ id: number; stable_id: string; name: string; description?: string }>;
}

export default function PathophysiologyPage() {
  const { data: diseases, isLoading } = useQuery({
    queryKey: ["diseases", ""],
    queryFn: () => apiFetch<DiseaseOpt[]>("/diseases"),
  });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const activeId = selectedId ?? diseases?.[0]?.id ?? null;

  const { data: wf, isLoading: wfLoading, error } = useQuery({
    queryKey: ["disease-workflow", activeId],
    queryFn: () => apiFetch<WorkflowResp>(`/diseases/${activeId}/workflow`),
    enabled: activeId !== null,
  });

  return (
    <AppShell
      title="Pathophysiology & Disease Mechanisms"
      subtitle="Cellular etiology, host-pathogen or oncogenic signaling mechanisms, and disease-linked genes"
    >
      <Card>
        <CardContent className="flex items-center gap-3 pt-5">
          <label className="text-xs font-semibold text-slate-700">Select Disease:</label>
          <Select
            className="max-w-sm"
            value={activeId ?? ""}
            onChange={(e) => setSelectedId(Number(e.target.value))}
          >
            {diseases?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.mondo_id || d.id})
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading || wfLoading} error={error as Error | null} isEmpty={!wf}>
        {wf && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <CardTitle>{wf.disease.name} — Mechanistic Pathophysiology</CardTitle>
                    <CardDescription>{wf.disease.mondo_id}</CardDescription>
                  </div>
                  <EvidenceBadge category="literature_supported" />
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-sm text-slate-700">
                <p className="leading-relaxed">{wf.disease.pathophysiology_summary || "No pathophysiology summary recorded."}</p>
                {wf.disease.epidemiology_notes && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <strong>Epidemiological Context:</strong> {wf.disease.epidemiology_notes}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Disease-Associated Genes & Genetic Drivers ({wf.genes.length})</CardTitle>
                <CardDescription>Verified gene links driving downstream pathway perturbation</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {wf.genes.map((g) => (
                  <div key={g.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {g.symbol} — {g.name}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{g.source_ref}</span>
                        <EvidenceBadge category={g.evidence_category} />
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">{g.summary || "Function summary pending UniProt sync."}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
