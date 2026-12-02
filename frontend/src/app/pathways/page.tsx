"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface PathwayItem {
  id: number;
  stable_id: string;
  source_db: string;
  name: string;
  category: string;
  description?: string;
  biochemical_steps: Array<{ step: number; enzyme: string; process: string }>;
}

export default function PathwaysPage() {
  const [q, setQ] = useState("");
  const { data: pathways, isLoading, error } = useQuery({
    queryKey: ["pathways", q],
    queryFn: () => apiFetch<PathwayItem[]>(`/diseases/pathways/all?q=${encodeURIComponent(q)}`),
  });

  return (
    <AppShell
      title="Biochemistry & Pathways"
      subtitle="Curated Reactome and Gene Ontology biochemical cascades linking disease physiology to druggable enzymes"
    >
      <Card>
        <CardContent className="pt-5">
          <Input
            placeholder="Filter pathways by Reactome/GO ID, name, or biochemical category..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!pathways || pathways.length === 0}>
        <div className="grid gap-4 lg:grid-cols-2">
          {pathways?.map((pw) => (
            <Card key={pw.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <CardTitle>{pw.name}</CardTitle>
                    <CardDescription>{pw.source_db}: {pw.stable_id} · {pw.category}</CardDescription>
                  </div>
                  <EvidenceBadge category="literature_supported" />
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-slate-600">{pw.description}</p>
                {pw.biochemical_steps?.length > 0 && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="font-semibold text-slate-800">Biochemical Reaction Steps</p>
                    {pw.biochemical_steps.map((st) => (
                      <div key={st.step} className="flex items-start gap-2">
                        <Badge variant="indigo">Step {st.step}</Badge>
                        <div>
                          <span className="font-semibold text-slate-900">{st.enzyme}: </span>
                          <span className="text-slate-600">{st.process}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </StateWrapper>
    </AppShell>
  );
}
