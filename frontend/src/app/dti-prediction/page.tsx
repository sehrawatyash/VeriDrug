"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Cpu, Download, Layers } from "lucide-react";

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

interface ModelBreakdownItem {
  model_type: string;
  algorithm: string;
  raw_score: number;
  calibrated_probability: number;
  decision_threshold: number;
  decision_label: string;
}

interface LocalFeatureSignal {
  feature: string;
  value: number;
  impact: number;
  direction: string;
}

interface PredResp {
  prediction_id: number;
  svg: string;
  canonical_smiles: string;
  target_name: string;
  protein_uniprot_id?: string;
  model_version: string;
  model_type?: string;
  model_validation_status?: string;
  algorithm: string;
  raw_score: number;
  calibrated_probability: number;
  decision_threshold: number;
  decision_label: string;
  consensus_probability?: number;
  model_breakdown?: ModelBreakdownItem[];
  predicted_pchembl?: number | null;
  applicability_domain_similarity: number;
  applicability_warning?: string | null;
  molecular_descriptors: Record<string, number>;
  local_feature_signals?: LocalFeatureSignal[];
  inference_ms?: number;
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

const MATCHED_PRESETS = [
  {
    label: "Gefitinib -> EGFR",
    uniprot: "P00533",
    smiles: "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
    note: "Verified selective EGFR tyrosine kinase inhibitor",
  },
  {
    label: "Imatinib -> ABL1",
    uniprot: "P00519",
    smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    note: "Type II BCR-ABL1 kinase inhibitor",
  },
  {
    label: "Crizotinib -> ALK",
    uniprot: "Q9UM73",
    smiles: "C[C@@H](Oc1cc(-c2cnn(C3CCNCC3)c2)cnc1N)c1c(Cl)ccc(F)c1Cl",
    note: "ALK tyrosine kinase inhibitor",
  },
  {
    label: "Vemurafenib -> BRAF",
    uniprot: "P15056",
    smiles: "CCCS(=O)(=O)Nc1ccc(F)c(C(=O)c2c[nH]c3ncc(-c4ccc(Cl)cc4)cc23)c1F",
    note: "Selective BRAF kinase inhibitor",
  },
  {
    label: "InhA Direct Inhibitor -> InhA",
    uniprot: "P9WGR1",
    smiles: "Oc1cc(Cl)ccc1Oc1ccc(Cl)cc1Cl",
    note: "Triclosan direct non-prodrug InhA enoyl-ACP reductase inhibitor",
  },
  {
    label: "Isoniazid (Prodrug) -> InhA",
    uniprot: "P9WGR1",
    smiles: "NNC(=O)c1ccncc1",
    note: "Parent prodrug requiring KatG activation into INH-NAD adduct",
  },
];

export default function DtiPredictionPage() {
  const qc = useQueryClient();
  const { activeProjectId } = useAuth();
  const [targetId, setTargetId] = useState<number | null>(null);
  const [smiles, setSmiles] = useState(MATCHED_PRESETS[0].smiles);
  const [modelType, setModelType] = useState("xgboost_dti");
  const [presetNote, setPresetNote] = useState<string>(MATCHED_PRESETS[0].note);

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

  // Default to EGFR (matching Gefitinib preset) if user hasn't picked another target yet
  const defaultTarget =
    targets?.find((t) => t.uniprot_id === "P00533") ?? targets?.[0] ?? null;
  const activeTargetId = targetId ?? defaultTarget?.id ?? null;

  const predictMut = useMutation({
    mutationFn: () =>
      apiFetch<PredResp>("/ml/predict", {
        method: "POST",
        body: JSON.stringify({
          target_id: activeTargetId,
          smiles,
          project_id: activeProjectId,
          model_type: modelType,
        }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ml-predictions"] });
      void qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
  });

  const pred = predictMut.data;

  const applyPreset = (p: (typeof MATCHED_PRESETS)[number]) => {
    setSmiles(p.smiles);
    setPresetNote(p.note);
    const matched = targets?.find((t) => t.uniprot_id === p.uniprot);
    if (matched) setTargetId(matched.id);
  };

  return (
    <AppShell
      title="Drug–Target Interaction (DTI) Prediction"
      subtitle="Run live validated ML inference (XGBoost / Random Forest / DeepDTI MLP) & pChEMBL estimation with applicability-domain checks"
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
            Select a matched drug–target benchmark or enter any valid SMILES &amp; protein target
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">Matched Benchmarks:</span>
            {MATCHED_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p)}
                className="rounded border border-teal-200 bg-teal-50/70 px-2.5 py-0.5 text-xs font-medium text-teal-900 hover:bg-teal-100"
              >
                {p.label}
              </button>
            ))}
          </div>

          {compounds && compounds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">Quick Reference SMILES:</span>
              {compounds.slice(0, 8).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSmiles(c.canonical_smiles);
                    setPresetNote(`Reference library compound: ${c.name}`);
                  }}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs hover:border-teal-400 hover:bg-teal-50"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}

          {presetNote && (
            <p className="text-[11px] text-slate-500">{presetNote}</p>
          )}

          <form
            className="grid gap-3 md:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              predictMut.mutate();
            }}
          >
            <Select
              value={activeTargetId ?? ""}
              onChange={(e) => setTargetId(Number(e.target.value))}
              aria-label="Select protein target"
            >
              {targets?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.symbol} ({t.uniprot_id})
                </option>
              ))}
            </Select>
            <Select
              value={modelType}
              onChange={(e) => setModelType(e.target.value)}
              aria-label="Select ML classifier"
            >
              <option value="xgboost_dti">XGBoost (Primary Calibrated)</option>
              <option value="rf_baseline">Random Forest Baseline</option>
              <option value="deep_dti">DeepDTI Neural MLP</option>
            </Select>
            <Input
              className="md:col-span-3 font-mono text-xs"
              required
              value={smiles}
              onChange={(e) => setSmiles(e.target.value)}
              placeholder="Enter canonical or isomeric SMILES..."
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
        emptyTitle="Submit a compound–target pair to run validated ML inference"
        emptyDescription="Predictions return calibrated probabilities, multi-model consensus, estimated pChEMBL, Tanimoto applicability-domain similarity, and per-compound feature sensitivity."
      >
        {pred && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <CardTitle className="min-w-0 flex-1">{pred.target_name}</CardTitle>
                    <EvidenceBadge category={pred.evidence_category} />
                  </div>
                  <CardDescription className="flex flex-wrap items-center gap-2 pt-1">
                    <span>
                      v{pred.model_version} · {pred.algorithm}
                    </span>
                    {pred.model_validation_status && (
                      <Badge variant={pred.model_validation_status === "validated" ? "emerald" : "amber"}>
                        <CheckCircle2 className="h-3 w-3" />
                        {pred.model_validation_status}
                      </Badge>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <MoleculeSvg svg={pred.svg} alt="Predicted compound" />
                  <p className="break-all rounded bg-slate-50 p-2 font-mono text-[10px] text-slate-600">
                    {pred.canonical_smiles}
                  </p>
                  {pred.inference_ms !== undefined && (
                    <p className="text-[11px] text-slate-500">
                      Live inference latency: <strong className="font-mono">{pred.inference_ms} ms</strong>
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>Computational Prediction &amp; Multi-Model Consensus</CardTitle>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">Threshold: {pred.decision_threshold.toFixed(2)}</Badge>
                      <Badge variant={pred.decision_label === "Predicted Active" ? "emerald" : "amber"}>
                        {pred.decision_label}
                      </Badge>
                    </div>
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
                      <p className="text-slate-500">Calibrated Prob.</p>
                      <p className="mt-1 text-lg font-bold text-teal-800">{pred.calibrated_probability.toFixed(3)}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3">
                      <p className="text-slate-500">Ensemble Consensus</p>
                      <p className="mt-1 text-lg font-bold text-slate-900">
                        {(pred.consensus_probability ?? pred.calibrated_probability).toFixed(3)}
                      </p>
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

                  {/* Multi-model comparison breakdown */}
                  {pred.model_breakdown && pred.model_breakdown.length > 0 && (
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                        <Layers className="h-3.5 w-3.5 text-teal-700" />
                        Cross-Model Comparison on This Pair
                      </p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {pred.model_breakdown.map((mb) => (
                          <div key={mb.model_type} className="rounded border border-slate-200 bg-white p-2.5">
                            <p className="truncate font-semibold text-slate-900">{mb.algorithm}</p>
                            <div className="mt-1 flex items-center justify-between">
                              <span className="font-mono font-bold text-teal-800">
                                {mb.calibrated_probability.toFixed(3)}
                              </span>
                              <Badge variant={mb.decision_label === "Predicted Active" ? "emerald" : "neutral"}>
                                {mb.decision_label === "Predicted Active" ? "Active" : "Inactive"}
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Per-prediction feature sensitivity */}
                  {pred.local_feature_signals && pred.local_feature_signals.length > 0 && (
                    <div className="space-y-2">
                      <p className="font-semibold text-slate-800">Local Molecular Drivers for This Prediction</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {pred.local_feature_signals.slice(0, 8).map((sig) => (
                          <div key={sig.feature} className="rounded border border-slate-200 bg-white p-2">
                            <p className="truncate font-mono text-[11px] font-semibold text-slate-800">{sig.feature}</p>
                            <p className="text-[11px] text-slate-500">val={sig.value}</p>
                            <p
                              className={`font-mono text-[11px] font-semibold ${
                                sig.impact > 0
                                  ? "text-emerald-700"
                                  : sig.impact < 0
                                  ? "text-rose-700"
                                  : "text-slate-500"
                              }`}
                            >
                              {sig.impact >= 0 ? `+${sig.impact.toFixed(3)}` : sig.impact.toFixed(3)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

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
