"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { MoleculeSvg } from "@/components/science/MoleculeSvgCard";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface OptimiseResp {
  parent: {
    canonical_smiles: string;
    molecular_weight: number;
    logp: number;
    tpsa: number;
    qed_score: number;
    admet_composite_score: number;
    svg: string;
  };
  analogues: Array<{
    transformation: string;
    rationale: string;
    smiles: string;
    tanimoto_to_parent: number;
    molecular_weight: number;
    delta_mw: number;
    logp: number;
    delta_logp: number;
    tpsa: number;
    delta_tpsa: number;
    qed_score: number;
    delta_qed: number;
    admet_score: number;
    lipinski_pass: boolean;
    pains_count: number;
    svg: string;
    evidence_category: string;
  }>;
  disclaimer: string;
}

export default function OptimisationPage() {
  const [smiles, setSmiles] = useState("Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1");

  const optMut = useMutation({
    mutationFn: () =>
      apiFetch<OptimiseResp>("/compounds/optimise", {
        method: "POST",
        body: JSON.stringify({ smiles }),
      }),
  });

  return (
    <AppShell
      title="Molecular Optimisation & Analogue Design"
      subtitle="RDKit medicinal chemistry bioisostere/R-group transformations with property delta tracking"
    >
      <Card>
        <CardHeader>
          <CardTitle>Generate Optimised Lead Analogues</CardTitle>
          <CardDescription>Apply fluorination, polar solubilization, pyridine scans, and amine masking to balance LogP, QED, and ADMET</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              optMut.mutate();
            }}
          >
            <Input
              className="flex-1 min-w-[260px] font-mono text-xs"
              required
              value={smiles}
              onChange={(e) => setSmiles(e.target.value)}
            />
            <Button type="submit" disabled={optMut.isPending}>
              <Sparkles className="h-4 w-4" />
              {optMut.isPending ? "Generating Analogues..." : "Generate Analogues"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={optMut.isPending}
        error={optMut.error as Error | null}
        isEmpty={!optMut.data}
        emptyTitle="Submit a lead SMILES to enumerate analogues"
        emptyDescription="Default structure is Imatinib. Click 'Generate Analogues' to inspect property deltas."
      >
        {optMut.data && (
          <div className="space-y-6">
            <Card className="border-indigo-200 bg-indigo-50/30">
              <CardHeader>
                <CardTitle>Parent Lead Reference</CardTitle>
                <CardDescription className="break-all font-mono text-[11px]">{optMut.data.parent.canonical_smiles}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-3 items-center">
                <MoleculeSvg svg={optMut.data.parent.svg} alt="Parent molecule" />
                <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                  <div><p className="text-slate-500">MW</p><p className="font-bold">{optMut.data.parent.molecular_weight}</p></div>
                  <div><p className="text-slate-500">cLogP</p><p className="font-bold">{optMut.data.parent.logp}</p></div>
                  <div><p className="text-slate-500">TPSA</p><p className="font-bold">{optMut.data.parent.tpsa}</p></div>
                  <div><p className="text-slate-500">QED</p><p className="font-bold">{optMut.data.parent.qed_score}</p></div>
                  <div><p className="text-slate-500">ADMET</p><p className="font-bold">{optMut.data.parent.admet_composite_score}</p></div>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {optMut.data.analogues.map((a) => (
                <Card key={a.smiles}>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <CardTitle className="min-w-0 flex-1 text-xs">{a.transformation}</CardTitle>
                      <EvidenceBadge category={a.evidence_category} />
                    </div>
                    <CardDescription>{a.rationale}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <MoleculeSvg svg={a.svg} alt={a.transformation} />
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant={a.delta_qed >= 0 ? "emerald" : "neutral"}>
                        ΔQED: {a.delta_qed >= 0 ? "+" : ""}{a.delta_qed}
                      </Badge>
                      <Badge variant="indigo">
                        ΔLogP: {a.delta_logp >= 0 ? "+" : ""}{a.delta_logp}
                      </Badge>
                      <Badge variant="teal">ADMET: {a.admet_score}</Badge>
                      <Badge variant="neutral">Tc: {a.tanimoto_to_parent}</Badge>
                    </div>
                    <p className="truncate font-mono text-[10px] text-slate-500">{a.smiles}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <p className="text-xs text-slate-500">{optMut.data.disclaimer}</p>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
