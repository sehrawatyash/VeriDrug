"use client";

import React, { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Atom } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { MoleculeSvg } from "@/components/science/MoleculeSvgCard";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface AnalyzedMolecule {
  name: string;
  svg: string;
  rdkit_descriptors: Record<string, unknown>;
  admet_profile: Record<string, unknown>;
  evidence_category: string;
}

interface CompoundShort {
  id: number;
  name: string;
  chembl_id?: string;
  canonical_smiles: string;
}

export default function MoleculesPage() {
  const [smiles, setSmiles] = useState("COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1");
  const [molName, setMolName] = useState("Gefitinib");

  const { data: library } = useQuery({
    queryKey: ["compounds", ""],
    queryFn: () => apiFetch<CompoundShort[]>("/compounds?limit=20"),
  });

  const analyzeMut = useMutation({
    mutationFn: () =>
      apiFetch<AnalyzedMolecule>("/compounds/analyze", {
        method: "POST",
        body: JSON.stringify({ smiles, name: molName }),
      }),
  });

  return (
    <AppShell
      title="Molecular Intelligence"
      subtitle="Live RDKit SMILES canonicalization, InChIKey generation, 2D structure rendering, and descriptor inspection"
    >
      <Card>
        <CardHeader>
          <CardTitle>Analyze Any Chemical Structure (SMILES)</CardTitle>
          <CardDescription>Select a curated library compound or enter a custom SMILES string</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {library && library.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {library.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSmiles(c.canonical_smiles);
                    setMolName(c.name);
                  }}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              analyzeMut.mutate();
            }}
          >
            <Input
              placeholder="Molecule Label"
              value={molName}
              onChange={(e) => setMolName(e.target.value)}
            />
            <Input
              className="md:col-span-2 font-mono text-xs"
              required
              placeholder="Enter SMILES..."
              value={smiles}
              onChange={(e) => setSmiles(e.target.value)}
            />
            <Button type="submit" disabled={analyzeMut.isPending}>
              <Atom className="h-4 w-4" />
              {analyzeMut.isPending ? "Analyzing..." : "Compute RDKit Profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={analyzeMut.isPending}
        error={analyzeMut.error as Error | null}
        isEmpty={!analyzeMut.data}
        emptyTitle="Submit a SMILES string to inspect structure & descriptors"
        emptyDescription="VeriDrug validates the molecular graph using RDKit, computes physicochemical descriptors, and renders a 2D depiction."
      >
        {analyzeMut.data && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="min-w-0">{analyzeMut.data.name}</CardTitle>
                  <EvidenceBadge category={analyzeMut.data.evidence_category} />
                </div>
                <CardDescription className="break-all font-mono text-[11px]">
                  {String(analyzeMut.data.rdkit_descriptors.inchikey)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <MoleculeSvg svg={analyzeMut.data.svg} alt={analyzeMut.data.name} />
                <p className="break-all rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
                  {String(analyzeMut.data.rdkit_descriptors.canonical_smiles)}
                </p>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Computed Physicochemical Descriptors</CardTitle>
                <CardDescription>Formula: {String(analyzeMut.data.rdkit_descriptors.molecular_formula)}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-3">
                {[
                  ["Molecular Weight", `${analyzeMut.data.rdkit_descriptors.molecular_weight} Da`],
                  ["Crippen cLogP", String(analyzeMut.data.rdkit_descriptors.logp)],
                  ["TPSA", `${analyzeMut.data.rdkit_descriptors.tpsa} Å²`],
                  ["H-Bond Donors", String(analyzeMut.data.rdkit_descriptors.hbd)],
                  ["H-Bond Acceptors", String(analyzeMut.data.rdkit_descriptors.hba)],
                  ["Rotatable Bonds", String(analyzeMut.data.rdkit_descriptors.rotatable_bonds)],
                  ["Aromatic Rings", String(analyzeMut.data.rdkit_descriptors.aromatic_rings)],
                  ["Fraction Csp3", String(analyzeMut.data.rdkit_descriptors.fraction_csp3)],
                  ["QED Drug-likeness", String(analyzeMut.data.rdkit_descriptors.qed_score)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">{k}</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">{v}</p>
                  </div>
                ))}
                <div className="sm:col-span-3 flex flex-wrap gap-2 pt-2">
                  <Badge variant={analyzeMut.data.rdkit_descriptors.lipinski_pass ? "emerald" : "amber"}>
                    Lipinski Violations: {String(analyzeMut.data.rdkit_descriptors.lipinski_violations)}
                  </Badge>
                  <Badge variant={analyzeMut.data.rdkit_descriptors.veber_pass ? "teal" : "rose"}>
                    Veber Oral Bioavailability: {analyzeMut.data.rdkit_descriptors.veber_pass ? "Pass" : "Fail"}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
