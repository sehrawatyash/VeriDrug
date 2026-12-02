"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface DrugItem {
  id: number;
  name: string;
  chembl_id?: string;
  clinical_phase: number;
  approval_status: string;
  mechanism_of_action?: string;
  indications: string[];
  pharmacokinetics?: { first_approval?: number };
  molecular_weight?: number;
  logp?: number;
}

export default function PharmacologyPage() {
  const [q, setQ] = useState("");
  const { data: drugs, isLoading, error } = useQuery({
    queryKey: ["drugs", q],
    queryFn: () => apiFetch<DrugItem[]>(`/targets/pharmacology/drugs?q=${encodeURIComponent(q)}`),
  });

  return (
    <AppShell
      title="Pharmacology & Clinical Mechanism"
      subtitle="Approved and investigational drugs, clinical phases, mechanisms of action, and indication profiles"
    >
      <Card>
        <CardContent className="pt-5">
          <Input
            placeholder="Filter drugs by name or mechanism of action (e.g. EGFR, InhA, kinase)..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!drugs || drugs.length === 0}>
        <div className="grid gap-4 md:grid-cols-2">
          {drugs?.map((d) => (
            <Card key={d.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <CardTitle>{d.name}</CardTitle>
                    <CardDescription>{d.chembl_id} · First approval: {d.pharmacokinetics?.first_approval || "N/A"}</CardDescription>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Badge variant="emerald">Phase {d.clinical_phase}</Badge>
                    <EvidenceBadge category="experimental_evidence" />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-700">
                <p><strong>Mechanism of Action:</strong> {d.mechanism_of_action}</p>
                <p><strong>Indications:</strong> {d.indications.join(", ") || "Investigational"}</p>
                <p className="text-slate-500">
                  MW: {d.molecular_weight ?? "—"} Da · cLogP: {d.logp ?? "—"}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </StateWrapper>
    </AppShell>
  );
}
