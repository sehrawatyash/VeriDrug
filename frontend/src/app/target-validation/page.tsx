"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface TargetOpt {
  id: number;
  symbol: string;
  name: string;
  chembl_target_id?: string;
}

interface TargetDetail {
  id: number;
  symbol: string;
  name: string;
  organism: string;
  uniprot_id?: string;
  chembl_target_id?: string;
  sequence_length: number;
  function_summary?: string;
  pdb_ids: string[];
  validation_tier: string;
  validation_evidence_summary?: string;
  bioactivities: Array<{
    id: number;
    compound_chembl_id: string;
    compound_name: string;
    standard_type: string;
    standard_value?: number;
    standard_units?: string;
    pchembl_value?: number;
    activity_label: string;
    publication_year?: number;
  }>;
  evidence: Array<{ id: number; claim_text: string; source_name: string; stable_identifier: string; evidence_category: string }>;
}

export default function TargetValidationPage() {
  const { data: targets, isLoading } = useQuery({
    queryKey: ["targets", ""],
    queryFn: () => apiFetch<TargetOpt[]>("/targets"),
  });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const activeId = selectedId ?? targets?.[0]?.id ?? null;

  const { data: detail, isLoading: dLoading, error } = useQuery({
    queryKey: ["target-detail", activeId],
    queryFn: () => apiFetch<TargetDetail>(`/targets/${activeId}`),
    enabled: activeId !== null,
  });

  return (
    <AppShell
      title="Target Validation & Assay Evidence"
      subtitle="Experimental bioactivity records, structural PDB coverage, and provenance audit per target"
    >
      <Card>
        <CardContent className="flex items-center gap-3 pt-5">
          <label className="text-xs font-semibold text-slate-700">Inspect Target:</label>
          <Select className="max-w-md" value={activeId ?? ""} onChange={(e) => setSelectedId(Number(e.target.value))}>
            {targets?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.symbol} ({t.chembl_target_id}) — {t.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading || dLoading} error={error as Error | null} isEmpty={!detail}>
        {detail && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{detail.symbol} — {detail.name}</CardTitle>
                    <CardDescription>UniProt {detail.uniprot_id} · ChEMBL {detail.chembl_target_id} · {detail.organism}</CardDescription>
                  </div>
                  <EvidenceBadge category={detail.validation_tier} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-slate-700">
                <p><strong>Validation Summary:</strong> {detail.validation_evidence_summary}</p>
                <p><strong>UniProt Function:</strong> {detail.function_summary}</p>
                <div className="flex flex-wrap gap-1.5">
                  <span className="font-semibold text-slate-900">PDB Structures:</span>
                  {detail.pdb_ids.map((pdb) => (
                    <Badge key={pdb} variant="indigo">{pdb}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Experimental Bioactivity Measurements ({detail.bioactivities.length})</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4">Compound</th>
                      <th className="py-2 pr-4">ChEMBL ID</th>
                      <th className="py-2 pr-4">Type</th>
                      <th className="py-2 pr-4">Value</th>
                      <th className="py-2 pr-4">pChEMBL</th>
                      <th className="py-2 pr-4">Activity</th>
                      <th className="py-2">Year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.bioactivities.map((b) => (
                      <tr key={b.id} className="border-b border-slate-100">
                        <td className="py-2 pr-4 font-semibold">{b.compound_name}</td>
                        <td className="py-2 pr-4 font-mono">{b.compound_chembl_id}</td>
                        <td className="py-2 pr-4">{b.standard_type}</td>
                        <td className="py-2 pr-4">{b.standard_value} {b.standard_units}</td>
                        <td className="py-2 pr-4 font-semibold">{b.pchembl_value ?? "—"}</td>
                        <td className="py-2 pr-4">
                          <Badge variant={b.activity_label === "active" ? "emerald" : "neutral"}>{b.activity_label}</Badge>
                        </td>
                        <td className="py-2">{b.publication_year ?? "—"}</td>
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
