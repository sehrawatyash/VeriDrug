"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface EvalItem {
  id: number;
  split_strategy: string;
  dataset_size: number;
  train_size: number;
  val_size: number;
  test_size: number;
  external_test_size: number;
  positive_count: number;
  negative_count: number;
  threshold?: number | null;
  metrics: {
    roc_auc?: number;
    pr_auc?: number;
    precision?: number;
    recall?: number;
    f1?: number;
    brier_score?: number;
    confusion_matrix?: number[][];
    roc_curve?: Array<{ x: number; y: number }>;
    pr_curve?: Array<{ x: number; y: number }>;
    calibration_bins?: Array<{ bin: string; mean_predicted: number; fraction_positive: number; count: number }>;
    mae?: number;
    rmse?: number;
    r2?: number;
    held_out_targets?: string[];
  };
  evaluated_at: string;
}

interface ModelItem {
  id: number;
  name: string;
  model_type: string;
  version: string;
  algorithm: string;
  task_type: string;
  training_dataset_desc: string;
  feature_spec: {
    compound_morgan_bits?: number;
    compound_descriptors?: string[];
    protein_features?: string[];
    total_feature_dim?: number;
    esm2_embeddings_enabled?: boolean;
  };
  hyperparameters?: {
    threshold?: number;
    top_features?: Array<{ feature: string; importance: number }>;
  };
  model_card: {
    intended_use?: string;
    out_of_scope?: string;
    split_strategy?: string;
    evaluation_date?: string;
  };
  limitations: string;
  evaluations: EvalItem[];
}

export default function MlEvaluationPage() {
  const [selectedSplit, setSelectedSplit] = useState("scaffold_test");
  const { data: models, isLoading, error } = useQuery({
    queryKey: ["ml-models"],
    queryFn: () => apiFetch<ModelItem[]>("/ml/models"),
  });

  const classifiers = models?.filter((m) => m.task_type === "classification") || [];
  const regressors = models?.filter((m) => m.task_type === "regression") || [];
  const xgbPrimary = classifiers.find((m) => m.model_type === "xgboost_dti") || classifiers[0];
  const activeEval =
    xgbPrimary?.evaluations.find((e) => e.split_strategy === selectedSplit) ||
    xgbPrimary?.evaluations[0];

  const comparisonData = classifiers.map((m) => {
    const ev =
      m.evaluations.find((e) => e.split_strategy === selectedSplit) || m.evaluations[0];
    return {
      name: m.model_type === "xgboost_dti" ? "XGBoost" : m.model_type === "rf_baseline" ? "RandomForest" : "DeepDTI MLP",
      ROC_AUC: ev?.metrics?.roc_auc ?? 0,
      PR_AUC: ev?.metrics?.pr_auc ?? 0,
      F1: ev?.metrics?.f1 ?? 0,
    };
  });

  const cm = activeEval?.metrics?.confusion_matrix;

  return (
    <AppShell
      title="ML Model Evaluation & Benchmarks"
      subtitle="Real scaffold-split, external holdout, and protein-cluster benchmark metrics persisted from ChEMBL training"
    >
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Evaluation Split Protocol:</label>
            <Select
              className="w-64"
              value={selectedSplit}
              onChange={(e) => setSelectedSplit(e.target.value)}
            >
              <option value="scaffold_test">Internal Bemis-Murcko Scaffold Test</option>
              <option value="external_scaffold_holdout">Independent External Scaffold Holdout</option>
              <option value="protein_cluster_holdout">Unseen Protein-Cluster Holdout (XGBoost)</option>
            </Select>
          </div>
          {xgbPrimary && (
            <Badge variant="teal">
              Version {xgbPrimary.version} · Dim={xgbPrimary.feature_spec.total_feature_dim}
            </Badge>
          )}
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!models || models.length === 0}>
        {xgbPrimary && activeEval && (
          <div className="space-y-6">
            {/* Benchmark Comparison Table */}
            <Card>
              <CardHeader>
                <CardTitle>Classifier Benchmark Comparison ({selectedSplit.replace(/_/g, " ")})</CardTitle>
                <CardDescription>
                  Dataset n={activeEval.dataset_size} (Train {activeEval.train_size} / Val {activeEval.val_size} / Test {activeEval.test_size} / Positives {activeEval.positive_count} / Negatives {activeEval.negative_count})
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 lg:grid-cols-2">
                <div className="min-w-0 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-3">Model</th>
                        <th className="py-2 pr-3">ROC-AUC</th>
                        <th className="py-2 pr-3">PR-AUC</th>
                        <th className="py-2 pr-3">Prec / Rec</th>
                        <th className="py-2 pr-3">F1</th>
                        <th className="py-2">Brier</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classifiers.map((m) => {
                        const ev =
                          m.evaluations.find((e) => e.split_strategy === selectedSplit) ||
                          m.evaluations[0];
                        return (
                          <tr key={m.id} className="border-b border-slate-100">
                            <td className="py-2.5 pr-3">
                              <p className="font-semibold text-slate-900">{m.name}</p>
                              <p className="text-[11px] text-slate-500">Threshold: {ev?.threshold ?? "0.50"}</p>
                            </td>
                            <td className="py-2.5 pr-3 font-bold text-teal-800">{ev?.metrics.roc_auc?.toFixed(3) ?? "—"}</td>
                            <td className="py-2.5 pr-3 font-bold text-indigo-800">{ev?.metrics.pr_auc?.toFixed(3) ?? "—"}</td>
                            <td className="py-2.5 pr-3">{ev?.metrics.precision?.toFixed(3)} / {ev?.metrics.recall?.toFixed(3)}</td>
                            <td className="py-2.5 pr-3 font-semibold">{ev?.metrics.f1?.toFixed(3) ?? "—"}</td>
                            <td className="py-2.5">{ev?.metrics.brier_score?.toFixed(3) ?? "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparisonData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" interval={0} tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend verticalAlign="top" height={28} />
                      <Bar dataKey="ROC_AUC" fill="#0f766e" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="PR_AUC" fill="#3730a3" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="F1" fill="#059669" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* ROC, PR, Calibration & Confusion Matrix */}
            <div className="grid gap-6 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle>XGBoost ROC Curve</CardTitle>
                  <CardDescription>ROC-AUC = {activeEval.metrics.roc_auc?.toFixed(4)}</CardDescription>
                </CardHeader>
                <CardContent className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={activeEval.metrics.roc_curve || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="x" type="number" domain={[0, 1]} tick={{ fontSize: 10 }} name="FPR" />
                      <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} name="TPR" />
                      <Tooltip />
                      <Line type="monotone" dataKey="y" stroke="#0f766e" strokeWidth={2} dot={false} name="TPR" />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>XGBoost Precision–Recall</CardTitle>
                  <CardDescription>PR-AUC = {activeEval.metrics.pr_auc?.toFixed(4)}</CardDescription>
                </CardHeader>
                <CardContent className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={activeEval.metrics.pr_curve || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="x" type="number" domain={[0, 1]} tick={{ fontSize: 10 }} name="Recall" />
                      <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} name="Precision" />
                      <Tooltip />
                      <Line type="monotone" dataKey="y" stroke="#3730a3" strokeWidth={2} dot={false} name="Precision" />
                    </LineChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Probability Calibration & Matrix</CardTitle>
                  <CardDescription>Brier Score = {activeEval.metrics.brier_score?.toFixed(4)}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="h-40 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={activeEval.metrics.calibration_bins || []} margin={{ top: 8, right: 10, left: -14, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="mean_predicted" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="fraction_positive" stroke="#059669" strokeWidth={2} name="Observed Pos Rate" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  {cm && (
                    <div className="grid grid-cols-2 gap-2 text-center text-xs">
                      <div className="rounded bg-emerald-50 p-2"><p className="text-slate-500">TN</p><p className="font-bold text-emerald-900">{cm[0][0]}</p></div>
                      <div className="rounded bg-rose-50 p-2"><p className="text-slate-500">FP</p><p className="font-bold text-rose-900">{cm[0][1]}</p></div>
                      <div className="rounded bg-amber-50 p-2"><p className="text-slate-500">FN</p><p className="font-bold text-amber-900">{cm[1][0]}</p></div>
                      <div className="rounded bg-teal-50 p-2"><p className="text-slate-500">TP</p><p className="font-bold text-teal-900">{cm[1][1]}</p></div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Bioactivity Regressor & Top Features */}
            <div className="grid gap-6 lg:grid-cols-2">
              {regressors.map((reg) => (
                <Card key={reg.id}>
                  <CardHeader>
                    <CardTitle>{reg.name} (v{reg.version})</CardTitle>
                    <CardDescription>
                      Computational pChEMBL (pIC50/pKi) estimation — never presented as wet-lab measurement
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    {reg.evaluations.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-slate-200 p-3">
                        <p className="font-semibold text-slate-800">{ev.split_strategy.replace(/_/g, " ")} (n={ev.test_size})</p>
                        <div className="mt-1.5 flex gap-4">
                          <span>MAE: <strong>{ev.metrics.mae?.toFixed(4)}</strong></span>
                          <span>RMSE: <strong>{ev.metrics.rmse?.toFixed(4)}</strong></span>
                          <span>R²: <strong>{ev.metrics.r2?.toFixed(4)}</strong></span>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ))}

              <Card>
                <CardHeader>
                  <CardTitle>Top XGBoost Feature Importances</CardTitle>
                  <CardDescription>RDKit Morgan fingerprint bits, physicochemical & protein sequence features</CardDescription>
                </CardHeader>
                <CardContent className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={(xgbPrimary.hyperparameters?.top_features || []).slice(0, 10)} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 10 }} />
                      <YAxis dataKey="feature" type="category" width={145} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="importance" fill="#0f766e" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>

            {/* Model Cards */}
            <div className="grid gap-4 md:grid-cols-2">
              {models?.map((m) => (
                <Card key={m.id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle>Model Card: {m.name}</CardTitle>
                      <Badge variant="indigo">v{m.version}</Badge>
                    </div>
                    <CardDescription>{m.algorithm}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-xs text-slate-600">
                    <p><strong>Training Dataset:</strong> {m.training_dataset_desc}</p>
                    <p><strong>Intended Use:</strong> {m.model_card.intended_use}</p>
                    <p><strong>Limitations:</strong> {m.limitations}</p>
                    <p><strong>Evaluated:</strong> {m.model_card.evaluation_date}</p>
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
