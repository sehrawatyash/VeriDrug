"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface TargetItem {
  id: number;
  chembl_target_id?: string;
  symbol: string;
  name: string;
  organism: string;
  disease_name?: string;
  uniprot_id?: string;
  sequence_length: number;
  pdb_ids: string[];
  tractability_score?: number;
  genetic_association_score?: number;
  priority_score: number;
  validation_tier: string;
  mechanism_of_action?: string;
}

export default function TargetsPage() {
  const [q, setQ] = useState("");
  const { data: targets, isLoading, error } = useQuery({
    queryKey: ["targets", q],
    queryFn: () => apiFetch<TargetItem[]>(`/targets?q=${encodeURIComponent(q)}`),
  });

  return (
    <AppShell
      title="Target Discovery & Prioritization"
      subtitle="Rank therapeutic proteins by genetic association, structural tractability, and UniProt/PDB/ChEMBL annotation"
    >
      <Card>
        <CardContent className="pt-5">
          <Input
            placeholder="Search target symbol (inhA, EGFR, BRAF, ABL1), UniProt ID, or ChEMBL target ID..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!targets || targets.length === 0}>
        <div className="space-y-3">
          {targets?.map((t, idx) => (
            <Card key={t.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>
                      #{idx + 1} · {t.symbol} — {t.name}
                    </CardTitle>
                    <CardDescription>
                      {t.disease_name || "Multi-indication"} · Organism: {t.organism} · UniProt: {t.uniprot_id} · ChEMBL: {t.chembl_target_id}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="teal">Priority: {t.priority_score.toFixed(3)}</Badge>
                    <EvidenceBadge category={t.validation_tier} />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
                <div className="space-y-1">
                  <p>
                    <strong>Mechanism:</strong> {t.mechanism_of_action}
                  </p>
                  <p>
                    <strong>Tractability:</strong> {t.tractability_score ?? "N/A"} · <strong>Genetic Score:</strong> {t.genetic_association_score ?? "N/A"} · <strong>Seq Len:</strong> {t.sequence_length} aa · <strong>PDBs:</strong> {t.pdb_ids?.slice(0, 5).join(", ") || "None"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link href="/target-validation">
                    <Button size="sm" variant="outline">Validation Evidence</Button>
                  </Link>
                  <Link href="/dti-prediction">
                    <Button size="sm">Run DTI Model</Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </StateWrapper>
    </AppShell>
  );
}
