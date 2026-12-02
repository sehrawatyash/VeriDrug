"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface CompoundItem {
  id: number;
  chembl_id?: string;
  name: string;
  canonical_smiles: string;
  molecular_formula?: string;
  molecular_weight?: number;
  logp?: number;
  tpsa?: number;
  hbd?: number;
  hba?: number;
  rotatable_bonds?: number;
  qed_score?: number;
  scaffold_smiles?: string;
  rdkit_descriptors?: {
    lipinski_pass?: boolean;
    lipinski_violations?: number;
    veber_pass?: boolean;
    pains_alerts?: string[];
    brenk_alerts?: string[];
    fraction_csp3?: number;
  };
}

export default function MedicinalChemistryPage() {
  const [q, setQ] = useState("");
  const { data: compounds, isLoading, error } = useQuery({
    queryKey: ["compounds", q],
    queryFn: () => apiFetch<CompoundItem[]>(`/compounds?q=${encodeURIComponent(q)}`),
  });

  return (
    <AppShell
      title="Medicinal Chemistry & SAR Profiling"
      subtitle="Murcko scaffolds, Lipinski/Veber compliance, PAINS/Brenk structural alerts, and QED lead quality"
    >
      <Card>
        <CardContent className="pt-5">
          <Input
            placeholder="Filter compounds by name, ChEMBL ID, or SMILES..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!compounds || compounds.length === 0}>
        <Card>
          <CardHeader>
            <CardTitle>Medicinal Chemistry Lead Matrix ({compounds?.length ?? 0})</CardTitle>
            <CardDescription>Computed deterministically with RDKit from canonical chemical structures</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 whitespace-nowrap">
                  <th className="py-2 pr-3">Compound</th>
                  <th className="py-2 pr-3">Formula</th>
                  <th className="py-2 pr-3">MW</th>
                  <th className="py-2 pr-3">cLogP</th>
                  <th className="py-2 pr-3">TPSA</th>
                  <th className="py-2 pr-3">QED</th>
                  <th className="py-2 pr-3">Lipinski / Veber</th>
                  <th className="py-2 pr-3">Alerts</th>
                  <th className="py-2">Scaffold</th>
                </tr>
              </thead>
              <tbody>
                {compounds?.map((c) => {
                  const pains = c.rdkit_descriptors?.pains_alerts?.length ?? 0;
                  const brenk = c.rdkit_descriptors?.brenk_alerts?.length ?? 0;
                  return (
                    <tr key={c.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900">{c.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{c.chembl_id}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{c.molecular_formula}</td>
                      <td className="py-2.5 pr-3">{c.molecular_weight?.toFixed(1)}</td>
                      <td className="py-2.5 pr-3">{c.logp?.toFixed(2)}</td>
                      <td className="py-2.5 pr-3">{c.tpsa?.toFixed(1)}</td>
                      <td className="py-2.5 pr-3 font-semibold">{c.qed_score?.toFixed(3)}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex gap-1">
                          <Badge variant={c.rdkit_descriptors?.lipinski_pass ? "emerald" : "amber"}>
                            Ro5: {c.rdkit_descriptors?.lipinski_pass ? "Pass" : "Viol"}
                          </Badge>
                          <Badge variant={c.rdkit_descriptors?.veber_pass ? "teal" : "neutral"}>
                            Veber: {c.rdkit_descriptors?.veber_pass ? "Pass" : "Fail"}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant={pains + brenk === 0 ? "emerald" : "rose"}>
                          PAINS {pains} / Brenk {brenk}
                        </Badge>
                      </td>
                      <td className="max-w-[180px] truncate py-2.5 font-mono text-[11px] text-slate-600">
                        {c.scaffold_smiles || "Acyclic"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </StateWrapper>
    </AppShell>
  );
}
