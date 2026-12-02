"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Cpu, Layers, Play, Server, ShieldAlert } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { DashboardStatCard } from "@/components/admin/AdminWidgets";
import {
  AdminModelRecord,
  ModelPerformanceChart,
  ModelRegistryTable,
  extractMetricSummary,
} from "@/components/admin/ModelCharts";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface ExperimentsResponse {
  available_datasets: Array<{ version: string; name: string; record_count: number; path: string }>;
  experiments: Array<{ id: number; name: string; status: string; algorithm: string }>;
}

export default function AdminMlOpsPage() {
  const [selectedModel, setSelectedModel] = useState<AdminModelRecord | null>(null);

  const modelsQuery = useQuery<AdminModelRecord[]>({
    queryKey: ["admin-center-models"],
    queryFn: () => apiFetch<AdminModelRecord[]>("/admin-center/models"),
  });

  const expQuery = useQuery<ExperimentsResponse>({
    queryKey: ["admin-center-experiments"],
    queryFn: () => apiFetch<ExperimentsResponse>("/admin-center/experiments"),
  });

  const models = modelsQuery.data ?? [];
  const activeModel = models.find((m) => m.is_active) ?? models[0] ?? null;
  const focused = selectedModel ?? activeModel;
  const experiments = expQuery.data?.experiments ?? [];
  const runningJobs = experiments.filter((e) => e.status === "running" || e.status === "queued").length;
  const failedJobs = experiments.filter((e) => e.status === "failed").length;
  const activeMetrics = extractMetricSummary(activeModel?.evaluations[0]?.metrics);

  return (
    <AdminShell
      title="AI & ML Operations Console"
      subtitle="Monitor active DTI prediction models, feature dimensionality, benchmark performance, and training pipelines"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/models">
            <Button variant="outline" size="sm">
              Manage Model Registry
            </Button>
          </Link>
          <Link href="/admin/training">
            <Button size="sm">
              <Play className="h-3.5 w-3.5" />
              Launch Experiment
            </Button>
          </Link>
        </div>
      }
    >
      <StateWrapper
        isLoading={modelsQuery.isLoading || expQuery.isLoading}
        error={(modelsQuery.error || expQuery.error) as Error | null}
        isEmpty={models.length === 0}
        emptyTitle="No ML models registered yet"
        emptyDescription="Register models or run the DTI training pipeline from Training & Experiments to populate ML Ops metrics."
      >
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DashboardStatCard
              label="Active DTI Engine"
              value={activeModel ? activeModel.model_type : "Not configured"}
              subtext={activeModel ? `v${activeModel.version} · ${activeModel.algorithm}` : "No active deployment"}
              icon={<Cpu className="h-5 w-5" />}
            />
            <DashboardStatCard
              label="Active ROC-AUC"
              value={activeMetrics.roc_auc !== undefined ? activeMetrics.roc_auc.toFixed(4) : "Not evaluated"}
              subtext={
                activeMetrics.pr_auc !== undefined ? `PR-AUC: ${activeMetrics.pr_auc.toFixed(4)}` : "Scaffold test holdout"
              }
              icon={<Server className="h-5 w-5" />}
            />
            <DashboardStatCard
              label="Active / Total Models"
              value={`${models.filter((m) => m.is_active).length} / ${models.length}`}
              subtext={`${models.filter((m) => m.validation_status === "validated").length} validated`}
              icon={<Layers className="h-5 w-5" />}
            />
            <DashboardStatCard
              label="Training Experiments"
              value={experiments.length}
              subtext={`${runningJobs} running · ${failedJobs} failed`}
              icon={<Play className="h-5 w-5" />}
            />
          </div>

          <ModelPerformanceChart models={models} />

          {/* Active Feature Spec + Governance Posture */}
          {focused && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-6">
                <CardHeader>
                  <CardTitle>Feature Engineering Pipeline ({focused.name})</CardTitle>
                  <CardDescription>Verified deterministic molecular &amp; target feature extraction spec</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Algorithm</p>
                      <p className="mt-0.5 font-semibold text-slate-900">{focused.algorithm}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">Inference Latency</p>
                      <p className="mt-0.5 font-mono font-semibold text-slate-900">
                        {focused.inference_avg_ms ? `${focused.inference_avg_ms} ms` : "Not measured"}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-sky-200">
                    {JSON.stringify(focused.feature_spec, null, 2)}
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-6">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                    Model Limitations &amp; Applicability Boundary
                  </CardTitle>
                  <CardDescription>Required disclosure surfaced on prediction responses and admin reports</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <p className="leading-relaxed text-slate-700">{focused.limitations}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={focused.validation_status === "validated" ? "emerald" : "rose"}>
                      Validation: {focused.validation_status}
                    </Badge>
                    <Badge variant={focused.artifact_exists ? "teal" : "rose"}>
                      Artifact {focused.artifact_exists ? "Present on Disk" : "Missing"}
                    </Badge>
                  </div>
                  <div className="pt-2">
                    <Link
                      href="/admin/models"
                      className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                    >
                      Open Governance Controls in Model Registry <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Registered Models Snapshot</CardTitle>
              <CardDescription>Click any row to inspect its feature pipeline and limitations above</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ModelRegistryTable
                models={models}
                selectedId={focused?.id ?? null}
                onSelect={setSelectedModel}
              />
            </CardContent>
          </Card>
        </div>
      </StateWrapper>
    </AdminShell>
  );
}
