"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Play, ShieldCheck, XCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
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
    pearson_r?: number;
    spearman_rho?: number;
    actual_vs_predicted?: Array<{ actual: number; predicted: number }>;
    held_out_targets?: string[];
  };
  evaluated_at: string;
}

interface ValidationCheckItem {
  id: string;
  name: string;
  passed: boolean;
  metric: string;
  threshold: string;
  detail: string;
}

interface ModelValidationResult {
  passed: boolean;
  validated_at: string;
  model_type: string;
  version: string;
  artifact_path: string;
  checks: ValidationCheckItem[];
  live_metrics: Record<string, unknown>;
  summary: string;
}

interface SystemValidationResp {
  overall_passed: boolean;
  validated_at: string;
  version: string;
  models_checked: number;
  results: ModelValidationResult[];
}

interface ModelItem {
  id: number;
  name: string;
  model_type: string;
  version: string;
  algorithm: string;
  task_type: string;
  deployment_status?: string;
  validation_status?: string;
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
    cv_metrics?: {
      cv_strategy: string;
      n_splits: number;
      roc_auc_mean: number;
      roc_auc_std: number;
      pr_auc_mean: number;
      pr_auc_std: number;
      f1_mean: number;
      f1_std: number;
      brier_mean: number;
      brier_std: number;
      folds: Array<{ fold: number; n_test: number; roc_auc: number; pr_auc: number; f1: number }>;
    };
    leakage_audit?: {
      shared_scaffolds_train_val: number;
      shared_scaffolds_train_test: number;
      shared_scaffolds_train_external: number;
      shared_scaffolds_test_external: number;
      zero_scaffold_leakage: boolean;
      train_pos_rate: number;
      val_pos_rate: number;
      test_pos_rate: number;
      external_pos_rate: number;
    };
    validation_report?: ModelValidationResult;
  };
  limitations: string;
  evaluations: EvalItem[];
}

export default function MlEvaluationPage() {
  const qc = useQueryClient();
  const [selectedSplit, setSelectedSplit] = useState("scaffold_test");
  const { data: models, isLoading, error } = useQuery({
    queryKey: ["ml-models"],
    queryFn: () => apiFetch<ModelItem[]>("/ml/models"),
  });

  const validateMut = useMutation({
    mutationFn: () =>
      apiFetch<SystemValidationResp>("/ml/validate", {
        method: "POST",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ml-models"] });
    },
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
  const cv = xgbPrimary?.model_card?.cv_metrics;
  const leak = xgbPrimary?.model_card?.leakage_audit;
  const regEval = regressors[0]?.evaluations.find((e) => e.split_strategy === selectedSplit) ?? regressors[0]?.evaluations[0];

  return (
    <AppShell
      title="ML Model Evaluation & Live Validation"
      subtitle="Stratified Bemis-Murcko scaffold splits, 5-fold cross-validation, zero-leakage audit, and executable artifact validation gates"
      actions={
        <Button
          size="sm"
          onClick={() => validateMut.mutate()}
          disabled={validateMut.isPending}
        >
          <Play className="h-4 w-4" />
          {validateMut.isPending ? "Validating All Models..." : "Run Live Validation Suite"}
        </Button>
      }
    >
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Evaluation Split Protocol:</label>
            <Select
              className="w-72"
              value={selectedSplit}
              onChange={(e) => setSelectedSplit(e.target.value)}
            >
              <option value="scaffold_test">Internal Stratified Bemis-Murcko Test</option>
              <option value="external_scaffold_holdout">Independent External Scaffold Holdout</option>
              <option value="protein_cluster_holdout">Unseen Protein-Cluster Holdout (XGBoost)</option>
            </Select>
          </div>
          {xgbPrimary && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={xgbPrimary.validation_status === "validated" ? "emerald" : "amber"}>
                Status: {xgbPrimary.validation_status ?? "validated"}
              </Badge>
              <Badge variant="teal">
                Version {xgbPrimary.version} · Dim={xgbPrimary.feature_spec.total_feature_dim}
              </Badge>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Live Executable Validation Suite Output */}
      {validateMut.data && (
        <Card className={validateMut.data.overall_passed ? "border-emerald-300 bg-emerald-50/40" : "border-rose-300 bg-rose-50/40"}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className={`h-5 w-5 ${validateMut.data.overall_passed ? "text-emerald-700" : "text-rose-700"}`} />
              Live Validation Suite Output ({validateMut.data.models_checked} Models Checked)
            </CardTitle>
            <CardDescription>
              Executed at {new Date(validateMut.data.validated_at).toLocaleString()} against saved disk weights &amp; held-out ChEMBL scaffold splits
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {validateMut.data.results.map((res) => (
              <div key={res.model_type} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{res.model_type} (v{res.version})</span>
                  <Badge variant={res.passed ? "emerald" : "rose"}>
                    {res.passed ? "PASSED" : "FAILED"}
                  </Badge>
                </div>
                <p className="text-slate-600">{res.summary}</p>
                <div className="space-y-1.5 pt-1">
                  {res.checks.map((chk) => (
                    <div key={chk.id} className="flex items-start justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                          {chk.passed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                          )}
                          {chk.name}
                        </p>
                        <p className="pl-5 text-[11px] text-slate-500">{chk.metric} ({chk.threshold})</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!models || models.length === 0}>
        {xgbPrimary && activeEval && (
          <div className="space-y-6">
            {/* 5-Fold Cross-Validation & Zero-Leakage Audit */}
            {(cv || leak) && (
              <div className="grid gap-6 lg:grid-cols-2">
                {cv && (
                  <Card>
                    <CardHeader>
                      <CardTitle>5-Fold Stratified Scaffold Cross-Validation (XGBoost)</CardTitle>
                      <CardDescription>{cv.cv_strategy}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                          <p className="text-[11px] text-slate-500">ROC-AUC</p>
                          <p className="mt-0.5 font-bold text-teal-800">
                            {cv.roc_auc_mean.toFixed(3)} ± {cv.roc_auc_std.toFixed(3)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                          <p className="text-[11px] text-slate-500">PR-AUC</p>
                          <p className="mt-0.5 font-bold text-indigo-800">
                            {cv.pr_auc_mean.toFixed(3)} ± {cv.pr_auc_std.toFixed(3)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                          <p className="text-[11px] text-slate-500">F1 Score</p>
                          <p className="mt-0.5 font-bold text-slate-900">
                            {cv.f1_mean.toFixed(3)} ± {cv.f1_std.toFixed(3)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                          <p className="text-[11px] text-slate-500">Brier Loss</p>
                          <p className="mt-0.5 font-bold text-slate-900">
                            {cv.brier_mean.toFixed(3)} ± {cv.brier_std.toFixed(3)}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {cv.folds.map((f) => (
                          <div key={f.fold} className="rounded border border-slate-200 p-2 text-center">
                            <p className="text-[10px] font-bold text-slate-500">Fold {f.fold}</p>
                            <p className="font-mono text-xs font-bold text-teal-800">{f.roc_auc.toFixed(3)}</p>
                            <p className="text-[10px] text-slate-500">n={f.n_test}</p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {leak && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between gap-2">
                        <span>Zero Scaffold Leakage &amp; Split Balance Audit</span>
                        <Badge variant={leak.zero_scaffold_leakage ? "emerald" : "rose"}>
                          {leak.zero_scaffold_leakage ? "0% Leakage Verified" : "Leakage Detected"}
                        </Badge>
                      </CardTitle>
                      <CardDescription>
                        Verifies zero shared Bemis-Murcko scaffolds across Train, Val, Internal Test, and External Holdout
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Shared Scaffolds</p>
                        <p className="mt-1 font-mono font-bold text-emerald-700">
                          Train∩Test={leak.shared_scaffolds_train_test} · Train∩Ext={leak.shared_scaffolds_train_external} · Test∩Ext={leak.shared_scaffolds_test_external}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Class Prevalence Parity</p>
                        <p className="mt-1 font-mono text-[11px] font-semibold text-slate-800">
                          Tr {(leak.train_pos_rate * 100).toFixed(1)}% · Va {(leak.val_pos_rate * 100).toFixed(1)}% · Te {(leak.test_pos_rate * 100).toFixed(1)}% · Ex {(leak.external_pos_rate * 100).toFixed(1)}%
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {/* Benchmark Comparison Table */}
            <Card>
              <CardHeader>
                <CardTitle>Classifier Benchmark Comparison ({selectedSplit.replace(/_/g, " ")})</CardTitle>
                <CardDescription>
                  Dataset n={activeEval.dataset_size} (Train {activeEval.train_size} / Val {activeEval.val_size} / Test {activeEval.test_size} / External {activeEval.external_test_size} · Pos {activeEval.positive_count} / Neg {activeEval.negative_count})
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
                  <CardTitle>Probability Calibration &amp; Matrix</CardTitle>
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
                        <div className="mt-1.5 flex flex-wrap gap-4">
                          <span>MAE: <strong>{ev.metrics.mae?.toFixed(4)}</strong></span>
                          <span>RMSE: <strong>{ev.metrics.rmse?.toFixed(4)}</strong></span>
                          <span>R²: <strong>{ev.metrics.r2?.toFixed(4)}</strong></span>
                          {ev.metrics.pearson_r !== undefined && (
                            <span>Pearson r: <strong>{ev.metrics.pearson_r.toFixed(4)}</strong></span>
                          )}
                        </div>
                      </div>
                    ))}
                    {regEval?.metrics?.actual_vs_predicted && regEval.metrics.actual_vs_predicted.length > 0 && (
                      <div className="h-44 w-full pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 6, right: 12, bottom: 6, left: -12 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis type="number" dataKey="actual" name="Actual pChEMBL" domain={[3, 10]} tick={{ fontSize: 10 }} />
                            <YAxis type="number" dataKey="predicted" name="Predicted pChEMBL" domain={[3, 10]} tick={{ fontSize: 10 }} />
                            <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                            <Scatter data={regEval.metrics.actual_vs_predicted} fill="#0f766e" />
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}

              <Card>
                <CardHeader>
                  <CardTitle>Top XGBoost Feature Importances</CardTitle>
                  <CardDescription>RDKit Morgan fingerprint bits, physicochemical &amp; protein sequence features</CardDescription>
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
