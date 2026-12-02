"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Filter } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { MoleculeSvg } from "@/components/science/MoleculeSvgCard";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface ScreenHit {
  id: number;
  chembl_id?: string;
  name: string;
  canonical_smiles: string;
  molecular_weight?: number;
  logp?: number;
  qed_score?: number;
  tanimoto_similarity: number;
  svg: string;
}

interface ScreenResp {
  query_canonical_smiles: string;
  query_scaffold: string;
  total_hits: number;
  hits: ScreenHit[];
}

export default function VirtualScreeningPage() {
  const [querySmiles, setQuerySmiles] = useState("NNC(=O)c1ccncc1");
  const [minTanimoto, setMinTanimoto] = useState(0.15);
  const [maxMw, setMaxMw] = useState(550);
  const [lipinskiOnly, setLipinskiOnly] = useState(false);

  const screenMut = useMutation({
    mutationFn: () =>
      apiFetch<ScreenResp>("/compounds/similarity-screen", {
        method: "POST",
        body: JSON.stringify({
          query_smiles: querySmiles,
          min_tanimoto: Number(minTanimoto),
          max_mw: Number(maxMw) || null,
          lipinski_only: lipinskiOnly,
        }),
      }),
  });

  return (
    <AppShell
      title="Virtual Screening (2D Fingerprint Similarity)"
      subtitle="Morgan FP (radius=2, 2048-bit) Tanimoto similarity screening with physicochemical property filters"
    >
      <Card>
        <CardHeader>
          <CardTitle>Ligand-Based Screening Query</CardTitle>
          <CardDescription>Screen the curated compound library against a reference pharmacophore SMILES</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 md:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              screenMut.mutate();
            }}
          >
            <Input
              className="md:col-span-2 font-mono text-xs"
              required
              value={querySmiles}
              onChange={(e) => setQuerySmiles(e.target.value)}
              placeholder="Query SMILES..."
            />
            <Input
              type="number"
              step="0.05"
              min={0}
              max={1}
              value={minTanimoto}
              onChange={(e) => setMinTanimoto(Number(e.target.value))}
              placeholder="Min Tanimoto"
            />
            <Input
              type="number"
              value={maxMw}
              onChange={(e) => setMaxMw(Number(e.target.value))}
              placeholder="Max MW (Da)"
            />
            <Button type="submit" disabled={screenMut.isPending}>
              <Filter className="h-4 w-4" />
              {screenMut.isPending ? "Screening..." : "Run Screen"}
            </Button>
          </form>
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={lipinskiOnly}
              onChange={(e) => setLipinskiOnly(e.target.checked)}
            />
            Restrict to Lipinski Rule-of-5 compliant compounds
          </label>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={screenMut.isPending}
        error={screenMut.error as Error | null}
        isEmpty={!screenMut.data || screenMut.data.hits.length === 0}
        emptyTitle="No virtual screening hits yet"
        emptyDescription="Click 'Run Screen' or lower the minimum Tanimoto similarity threshold to inspect library matches."
      >
        {screenMut.data && (
          <div className="space-y-4">
            <p className="text-xs font-medium text-slate-600">
              Found <strong>{screenMut.data.total_hits}</strong> matches (Query scaffold:{" "}
              <code className="font-mono">{screenMut.data.query_scaffold}</code>)
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {screenMut.data.hits.map((h) => (
                <Card key={h.id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="min-w-0">{h.name}</CardTitle>
                      <Badge variant="teal">Tc = {h.tanimoto_similarity.toFixed(3)}</Badge>
                    </div>
                    <CardDescription>{h.chembl_id}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <MoleculeSvg svg={h.svg} alt={h.name} />
                    <p className="text-slate-600">
                      MW: {h.molecular_weight?.toFixed(1)} · cLogP: {h.logp?.toFixed(2)} · QED: {h.qed_score?.toFixed(3)}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
