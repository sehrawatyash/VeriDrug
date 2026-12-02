"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { MoleculeSvg } from "@/components/science/MoleculeSvgCard";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface AdmetResp {
  name: string;
  svg: string;
  admet: {
    canonical_smiles: string;
    esol_log_s: number;
    solubility_class: string;
    gi_absorption: string;
    bbb_permeant: boolean;
    herg_risk: string;
    cyp_inhibition_risk: string;
    mutagenicity_structural_alert: boolean;
    pains_alerts: string[];
    brenk_alerts: string[];
    admet_composite_score: number;
    methodology_note: string;
    evidence_category: string;
  };
}

export default function AdmetPage() {
  const [smiles, setSmiles] = useState("Cc1c(C)c2ccc(OCCN(C)C)cc2nc1-c1ccc(Br)cn1");
  const [name, setName] = useState("Test Lipophilic Amine");

  const admetMut = useMutation({
    mutationFn: () =>
      apiFetch<AdmetResp>("/compounds/admet", {
        method: "POST",
        body: JSON.stringify({ smiles, name }),
      }),
  });

  return (
    <AppShell
      title="ADMET & Toxicity Profiling"
      subtitle="Computational Delaney ESOL solubility, Egan BOILED-Egg permeation, hERG/CYP alerts, and PAINS/Brenk filters"
    >
      <Card>
        <CardContent className="pt-5">
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              admetMut.mutate();
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Label" />
            <Input
              className="md:col-span-2 font-mono text-xs"
              required
              value={smiles}
              onChange={(e) => setSmiles(e.target.value)}
            />
            <Button type="submit" disabled={admetMut.isPending}>
              <ShieldAlert className="h-4 w-4" />
              {admetMut.isPending ? "Evaluating..." : "Run ADMET Screen"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={admetMut.isPending}
        error={admetMut.error as Error | null}
        isEmpty={!admetMut.data}
        emptyTitle="Submit a compound SMILES for ADMET screening"
        emptyDescription="Outputs are computational estimates requiring experimental pharmacokinetic and toxicology confirmation."
      >
        {admetMut.data && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="min-w-0">{admetMut.data.name}</CardTitle>
                  <EvidenceBadge category={admetMut.data.admet.evidence_category} />
                </div>
                <CardDescription>Composite Score: {admetMut.data.admet.admet_composite_score}</CardDescription>
              </CardHeader>
              <CardContent>
                <MoleculeSvg svg={admetMut.data.svg} alt={admetMut.data.name} />
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Computational ADMET & Safety Assessment</CardTitle>
                <CardDescription>{admetMut.data.admet.methodology_note}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-slate-500">ESOL Aqueous Solubility (logS)</p>
                  <p className="mt-1 text-sm font-bold">
                    {admetMut.data.admet.esol_log_s} ({admetMut.data.admet.solubility_class})
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-slate-500">GI Absorption / BBB Permeant</p>
                  <p className="mt-1 text-sm font-bold">
                    GI: {admetMut.data.admet.gi_absorption} · BBB: {admetMut.data.admet.bbb_permeant ? "Yes" : "No"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-slate-500">hERG Cardiotoxicity Risk Heuristic</p>
                  <Badge variant={admetMut.data.admet.herg_risk === "Low" ? "emerald" : "rose"} className="mt-1">
                    {admetMut.data.admet.herg_risk}
                  </Badge>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-slate-500">CYP3A4 Inhibition & Mutagenicity Flag</p>
                  <p className="mt-1 font-semibold">
                    CYP: {admetMut.data.admet.cyp_inhibition_risk} · Alert: {admetMut.data.admet.mutagenicity_structural_alert ? "Flagged" : "Clear"}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
