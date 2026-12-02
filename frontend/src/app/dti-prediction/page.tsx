"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Cpu, Download } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { MoleculeSvg } from "@/components/science/MoleculeSvgCard";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { apiFetch, downloadAuthenticatedFile } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface TargetOpt {
  id: number;
  symbol: string;
  name: string;
  uniprot_id?: string;
  chembl_target_id?: string;
}

interface CompoundOpt {
  id: number;
  name: string;
  canonical_smiles: string;
}

interface PredResp {
  prediction_id: number;
  svg: string;
  canonical_smiles: string;
  target_name: string;
  protein_uniprot_id?: string;
  model_version: string;
  algorithm: string;
  raw_score: number;
  calibrated_probability: number;
  decision_threshold: number;
  decision_label: string;
  predicted_pchembl?: number | null;
  applicability_domain_similarity: number;
  applicability_warning?: string | null;
  molecular_descriptors: Record<string, number>;
  evidence_category: string;
  disclaimer: string;
  created_at: string;
}

interface PredHistoryItem {
  id: number;
  target_name: string;
  smiles: string;
  calibrated_probability?: number;
  raw_score: number;
  predicted_pchembl?: number;
  decision_label: string;
  applicability_domain_similarity: number;
  created_at: string;
}

export default function DtiPredictionPage() {
  const qc = useQueryClient();
  const { activeProjectId } = useAuth();
  const [targetId, setTargetId] = useState<number | null>(null);
  const [smiles, setSmiles] = useState("COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1");

  const { data: targets } = useQuery({
    queryKey: ["targets", ""],
    queryFn: () => apiFetch<TargetOpt[]>("/targets"),
  });
  const { data: compounds } = useQuery({
    queryKey: ["compounds", ""],
    queryFn: () => apiFetch<CompoundOpt[]>("/compounds?limit=15"),
  });
  const { data: history, isLoading: histLoading } = useQuery({
    queryKey: ["ml-predictions"],
    queryFn: () => apiFetch<PredHistoryItem[]>("/ml/predictions?limit=25"),
  });

  const activeTargetId = targetId ?? targets?.[0]?.id ?? null;

  const predictMut = useMutation({
    mutationFn: () =>
      apiFetch<PredResp>("/ml/predict", {
        method: "POST",
        body: JSON.stringify({
          target_id: activeTargetId,
          smiles,
          project_id: activeProjectId,
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ml-predictions"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const pred = predictMut.data;

  return (
    <AppShell
      title="Drug–Target Interaction (DTI) Prediction"
      subtitle="Run live XGBoost DTI inference & pChEMBL estimation with RDKit features and applicability-domain checks"
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void downloadAuthenticatedFile(
              "/ml/predictions?format=csv",
              "veridrug_dti_predictions.csv"
            )
          }
        >
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle>Run Computational DTI Inference</CardTitle>
          <CardDescription>
            Select a protein target, choose a reference drug or enter any valid SMILES string
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {compounds && compounds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">Quick SMILES:</span>
              {compounds.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSmiles(c.canonical_smiles)}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs hover:border-teal-400 hover:bg-teal-50"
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
              predictMut.mutate();
            }}
          >
            <Select
              value={activeTargetId ?? ""}
              onChange={(e) => setTargetId(Number(e.target.value))}
            >
              {targets?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.symbol} ({t.uniprot_id})
                </option>
              ))}
            </Select>
            <Input
              className="md:col-span-2 font-mono text-xs"
              required
              value={smiles}
              onChange={(e) => setSmiles(e.target.value)}
              placeholder="Enter SMILES..."
            />
            <Button type="submit" disabled={predictMut.isPending || !activeTargetId}>
              <Cpu className="h-4 w-4" />
              {predictMut.isPending ? "Running Model..." : "Predict DTI"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <StateWrapper
        isLoading={predictMut.isPending}
        error={predictMut.error as Error | null}
        isEmpty={!pred}
        emptyTitle="Submit a compound–target pair to run XGBoost DTI inference"
        emptyDescription="Predictions return calibrated probabilities, estimated pChEMBL, Tanimoto applicability-domain similarity, and uncertainty disclaimers."
      >
        {pred && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <CardTitle className="min-w-0 flex-1">{pred.target_name}</CardTitle>
                  <EvidenceBadge category={pred.evidence_category} />
                </div>
                <CardDescription>Model v{pred.model_version} · {pred.algorithm}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <MoleculeSvg svg={pred.svg} alt="Predicted compound" />
                <p className="break-all rounded bg-slate-50 p-2 font-mono text-[10px] text-slate-600">
                  {pred.canonical_smiles}
                </p>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>Computational Prediction Output</CardTitle>
                  <Badge variant={pred.decision_label === "Predicted Active" ? "emerald" : "amber"}>
                    {pred.decision_label}
                  </Badge>
                </div>
                <CardDescription>{pred.disclaimer}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {pred.applicability_warning && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>{pred.applicability_warning}</span>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="text-slate-500">Calibrated Probability</p>
                    <p className="mt-1 text-lg font-bold text-teal-800">{pred.calibrated_probability.toFixed(3)}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="text-slate-500">Raw XGB Score</p>
                    <p className="mt-1 text-lg font-bold text-slate-900">{pred.raw_score.toFixed(3)}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="text-slate-500">Est. pChEMBL (XGBReg)</p>
                    <p className="mt-1 text-lg font-bold text-indigo-800">{pred.predicted_pchembl?.toFixed(2) ?? "—"}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="text-slate-500">AD Max Tanimoto</p>
                    <p className="mt-1 text-lg font-bold text-slate-900">{pred.applicability_domain_similarity.toFixed(3)}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  {Object.entries(pred.molecular_descriptors).slice(0, 6).map(([k, v]) => (
                    <div key={k} className="min-w-0">
                      <p className="truncate text-[10px] text-slate-500">{k}</p>
                      <p className="font-semibold">{v}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>

      {/* Prediction History */}
      <Card>
        <CardHeader>
          <CardTitle>Ranked Prediction History ({history?.length ?? 0})</CardTitle>
          <CardDescription>Persisted computational predictions stored with applicability domain scores</CardDescription>
        </CardHeader>
        <CardContent>
          <StateWrapper isLoading={histLoading} isEmpty={!history || history.length === 0}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 whitespace-nowrap">
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2 pr-3">SMILES</th>
                    <th className="py-2 pr-3">Calibrated Prob</th>
                    <th className="py-2 pr-3">Est. pChEMBL</th>
                    <th className="py-2 pr-3">AD Tanimoto</th>
                    <th className="py-2">Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {history?.map((h) => (
                    <tr key={h.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-semibold">{h.target_name}</td>
                      <td className="max-w-[200px] truncate py-2 pr-3 font-mono text-[11px]">{h.smiles}</td>
                      <td className="py-2 pr-3 font-bold text-teal-800">{(h.calibrated_probability ?? h.raw_score).toFixed(3)}</td>
                      <td className="py-2 pr-3">{h.predicted_pchembl?.toFixed(2) ?? "—"}</td>
                      <td className="py-2 pr-3">{h.applicability_domain_similarity.toFixed(3)}</td>
                      <td className="py-2">
                        <Badge variant={h.decision_label === "Predicted Active" ? "emerald" : "amber"}>
                          {h.decision_label}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </StateWrapper>
        </CardContent>
      </Card>
    </AppShell>
  );
}
