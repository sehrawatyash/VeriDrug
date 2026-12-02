"use client";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Globe2, Save } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface UnfamiliarResp {
  query: string;
  resolution_status: string;
  is_unfamiliar: boolean;
  note?: string;
  local_match?: { id: number; name: string; mondo_id?: string; description?: string; synonyms: string[] };
  ontology_candidates?: Array<{ ontology: string; obo_id?: string; label?: string; description?: string; synonyms?: string[] }>;
  protein_candidates?: Array<{ uniprot_id: string; name: string; gene_symbol: string; organism: string; sequence_length: number; sequence?: string; pdb_ids?: string[] }>;
  pathway_candidates?: Array<{ stable_id: string; name: string }>;
  molecule_candidates?: Array<{ chembl_id: string; pref_name: string; max_phase?: number }>;
  verified_facts: Array<{ claim: string; source: string; stable_identifier?: string; evidence_category: string }>;
  hypotheses: Array<{ claim: string; evidence_category: string }>;
  missing_information: string[];
  external_sources_queried: Array<{ source: string; status: string; error?: string }>;
}

export default function UnfamiliarDiseasePage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("Cystic Fibrosis");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const investigateMut = useMutation({
    mutationFn: () =>
      apiFetch<UnfamiliarResp>("/diseases/unfamiliar/investigate", {
        method: "POST",
        body: JSON.stringify({ query }),
      }),
    onSuccess: () => setSavedNotice(null),
  });

  const saveMut = useMutation({
    mutationFn: () => {
      const data = investigateMut.data!;
      const topOnt = data.ontology_candidates?.[0];
      return apiFetch<{ id: number; name: string }>("/diseases/unfamiliar/save", {
        method: "POST",
        body: JSON.stringify({
          name: topOnt?.label || data.query,
          mondo_id: topOnt?.obo_id?.startsWith("MONDO") ? topOnt.obo_id : undefined,
          doid_id: topOnt?.obo_id?.startsWith("DOID") ? topOnt.obo_id : undefined,
          description: topOnt?.description || `Externally investigated disease profile for ${data.query}.`,
          synonyms: topOnt?.synonyms || [],
          proteins: data.protein_candidates || [],
          pathways: data.pathway_candidates || [],
          verification_status: data.verified_facts.length > 0 ? "partial" : "hypothesis",
        }),
      });
    },
    onSuccess: (res) => {
      setSavedNotice(`Saved reviewed profile '${res.name}' (#${res.id}) to PostgreSQL repository.`);
      void qc.invalidateQueries({ queryKey: ["diseases"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const res = investigateMut.data;

  return (
    <AppShell
      title="Unfamiliar Disease Investigation"
      subtitle="Distinguish local synonyms from genuinely unfamiliar diseases, query MONDO/DOID/UniProt/ChEMBL/Reactome, and separate facts from gaps"
    >
      <Card>
        <CardHeader>
          <CardTitle>Investigate Disease Identity & External Evidence</CardTitle>
          <CardDescription>
            Try &ldquo;TB&rdquo; (synonym check) or an unfamiliar condition like &ldquo;Cystic Fibrosis&rdquo;, &ldquo;Chagas disease&rdquo;, or &ldquo;Huntington disease&rdquo;
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              investigateMut.mutate();
            }}
          >
            <Input
              className="flex-1 min-w-[260px]"
              required
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter disease name or synonym..."
            />
            <Button type="submit" disabled={investigateMut.isPending}>
              <Globe2 className="h-4 w-4" />
              {investigateMut.isPending ? "Querying Sources..." : "Investigate Disease"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={investigateMut.isPending}
        error={investigateMut.error as Error | null}
        isEmpty={!res}
        emptyTitle="Enter any disease to run provenance-tracked resolution"
        emptyDescription="VeriDrug checks local synonyms first, then queries EBI OLS4, UniProtKB, Reactome, and ChEMBL without fabricating missing evidence."
      >
        {res && (
          <div className="space-y-6">
            {savedNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                {savedNotice}
              </div>
            )}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Resolution Status: {res.resolution_status.replace(/_/g, " ")}</CardTitle>
                    <CardDescription>{res.note || "Local repository check complete."}</CardDescription>
                  </div>
                  {res.is_unfamiliar && (
                    <Button size="sm" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
                      <Save className="h-4 w-4" />
                      {saveMut.isPending ? "Saving..." : "Save Reviewed Disease Profile"}
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {res.local_match && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-3">
                    <p className="font-semibold text-teal-900">
                      Local Match: {res.local_match.name} ({res.local_match.mondo_id})
                    </p>
                    <p className="mt-1 text-teal-800">{res.local_match.description}</p>
                  </div>
                )}

                {res.external_sources_queried.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {res.external_sources_queried.map((s) => (
                      <Badge key={s.source} variant={s.status === "ok" ? "emerald" : "amber"}>
                        {s.source}: {s.status}
                      </Badge>
                    ))}
                  </div>
                )}

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-2 rounded-lg border border-slate-200 p-4">
                    <p className="font-semibold text-slate-900">Verified Facts & Source Identifiers</p>
                    {res.verified_facts.length > 0 ? (
                      res.verified_facts.map((f, i) => (
                        <div key={i} className="rounded border border-slate-100 bg-slate-50 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-700">{f.source}</span>
                            <EvidenceBadge category={f.evidence_category} />
                          </div>
                          <p className="mt-1 text-slate-600">{f.claim}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-slate-500">No verified facts returned.</p>
                    )}
                  </div>

                  <div className="space-y-3 rounded-lg border border-slate-200 p-4">
                    <div>
                      <p className="font-semibold text-slate-900">Missing Information & Evidence Gaps</p>
                      {res.missing_information.length > 0 ? (
                        <ul className="mt-2 space-y-1.5 text-amber-900">
                          {res.missing_information.map((m, i) => (
                            <li key={i} className="flex items-start gap-1.5 rounded bg-amber-50 p-2">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                              <span>{m}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-slate-500">No missing information gaps reported.</p>
                      )}
                    </div>

                    {res.hypotheses.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-900">Separated Computational Hypotheses</p>
                        {res.hypotheses.map((h, i) => (
                          <div key={i} className="mt-1.5 rounded border border-teal-200 bg-teal-50/40 p-2.5">
                            <EvidenceBadge category={h.evidence_category} />
                            <p className="mt-1 text-slate-700">{h.claim}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
