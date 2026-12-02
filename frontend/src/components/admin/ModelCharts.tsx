"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";

export interface ModelEvaluationItem {
  id: number;
  split_strategy: string;
  dataset_size: number;
  train_size: number;
  val_size: number;
  test_size: number;
  external_test_size: number;
  positive_count: number;
  negative_count: number;
  threshold: number;
  metrics: Record<string, unknown>;
  evaluated_at: string;
}

export interface AdminModelRecord {
  id: number;
  name: string;
  model_type: string;
  version: string;
  algorithm: string;
  task_type: string;
  purpose: string;
  artifact_path: string;
  artifact_exists: boolean;
  training_dataset_desc: string;
  dataset_version?: string | null;
  deployment_status: string;
  validation_status: string;
  is_active: boolean;
  training_duration_seconds?: number | null;
  inference_avg_ms?: number | null;
  deployed_at?: string | null;
  created_at: string;
  feature_spec: Record<string, unknown>;
  hyperparameters: Record<string, unknown>;
  model_card: Record<string, unknown>;
  limitations: string;
  evaluations: ModelEvaluationItem[];
}

export function extractMetricSummary(metrics: Record<string, unknown> | undefined): Record<string, number> {
  if (!metrics) return {};
  const nested =
    (metrics.test_metrics as Record<string, unknown> | undefined) ??
    (metrics.external_test_metrics as Record<string, unknown> | undefined) ??
    metrics;
  const out: Record<string, number> = {};
  for (const key of ["roc_auc", "pr_auc", "f1", "precision", "recall", "brier_score", "r2", "rmse", "mae"]) {
    const raw = nested[key] ?? metrics[key];
    if (typeof raw === "number" && Number.isFinite(raw)) {
      out[key] = raw;
    }
  }
  return out;
}

export function ModelPerformanceChart({ models }: { models: AdminModelRecord[] }) {
  const chartData = models
    .filter((m) => m.task_type === "classification")
    .map((m) => {
      const mStats = extractMetricSummary(m.evaluations[0]?.metrics);
      return {
        label: `${m.model_type} (${m.version})`,
        roc_auc: mStats.roc_auc ?? null,
        pr_auc: mStats.pr_auc ?? null,
        f1: mStats.f1 ?? null,
        precision: mStats.precision ?? null,
        recall: mStats.recall ?? null,
      };
    })
    .filter((row) => row.roc_auc !== null || row.f1 !== null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Classification Model Benchmark Comparison (Scaffold-Split Test Metrics)</CardTitle>
        <CardDescription>
          Real persisted evaluation scores across registered DTI classifiers; models without evaluations are excluded
        </CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <p className="text-xs text-slate-500">
            No classifier evaluation metrics found yet. Run training or register evaluations to inspect benchmarks.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: 4, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} interval={0} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="roc_auc" name="ROC-AUC" fill="#0f766e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pr_auc" name="PR-AUC" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="f1" name="F1 Score" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="precision" name="Precision" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ModelRegistryTable({
  models,
  selectedId,
  onSelect,
  onLifecycleClick,
}: {
  models: AdminModelRecord[];
  selectedId: number | null;
  onSelect: (model: AdminModelRecord) => void;
  onLifecycleClick?: (model: AdminModelRecord, action: "validate" | "approve_override" | "deploy" | "rollback" | "deactivate") => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
            <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Model &amp; Version</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Algorithm / Task</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Validation</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Deployment</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Key Metrics</th>
            <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Artifact</th>
            {onLifecycleClick && (
              <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Governance Actions</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {models.map((m) => {
            const summary = extractMetricSummary(m.evaluations[0]?.metrics);
            const isSelected = selectedId === m.id;
            return (
              <tr
                key={m.id}
                onClick={() => onSelect(m)}
                className={`cursor-pointer transition-colors ${
                  isSelected ? "bg-teal-50/60" : "hover:bg-slate-50/80"
                }`}
              >
                <td className="px-3 py-3">
                  <p className="font-semibold text-slate-900">{m.name}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {m.model_type} · v{m.version}
                  </p>
                </td>
                <td className="px-3 py-3 text-slate-700">
                  <p className="font-medium">{m.algorithm}</p>
                  <p className="text-[11px] text-slate-500">{m.task_type}</p>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Badge
                    variant={
                      m.validation_status === "validated"
                        ? "emerald"
                        : m.validation_status === "override_approved"
                        ? "indigo"
                        : "rose"
                    }
                  >
                    {m.validation_status}
                  </Badge>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Badge
                    variant={
                      m.deployment_status === "deployed" || m.is_active
                        ? "teal"
                        : m.deployment_status === "rolled_back"
                        ? "amber"
                        : "neutral"
                    }
                  >
                    {m.is_active ? "active / deployed" : m.deployment_status}
                  </Badge>
                </td>
                <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                  {Object.keys(summary).length === 0 ? (
                    <span className="text-slate-400">Not evaluated</span>
                  ) : m.task_type === "classification" ? (
                    <span>
                      AUC {summary.roc_auc?.toFixed(3) ?? "–"} · PR {summary.pr_auc?.toFixed(3) ?? "–"} · F1{" "}
                      {summary.f1?.toFixed(3) ?? "–"}
                    </span>
                  ) : (
                    <span>
                      R² {summary.r2?.toFixed(3) ?? "–"} · RMSE {summary.rmse?.toFixed(3) ?? "–"}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Badge variant={m.artifact_exists ? "emerald" : "rose"}>
                    {m.artifact_exists ? "Verified" : "Missing"}
                  </Badge>
                </td>
                {onLifecycleClick && (
                  <td
                    className="whitespace-nowrap px-3 py-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-wrap gap-1.5">
                      {m.validation_status !== "validated" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onLifecycleClick(m, "validate")}
                        >
                          Validate
                        </Button>
                      )}
                      {!m.is_active && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => onLifecycleClick(m, "deploy")}
                        >
                          Deploy
                        </Button>
                      )}
                      {m.is_active ? (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => onLifecycleClick(m, "deactivate")}
                        >
                          Deactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onLifecycleClick(m, "rollback")}
                        >
                          Rollback
                        </Button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
