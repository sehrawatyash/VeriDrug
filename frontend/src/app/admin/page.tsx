"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Dna,
  FlaskConical,
  GitBranch,
  Globe2,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles,
  Users,
  Webhook,
} from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { ActivityTimeline, DashboardStatCard, SystemHealthCard } from "@/components/admin/AdminWidgets";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface OverviewResponse {
  summary_cards: {
    total_users: number;
    active_users: number;
    total_diseases: number;
    total_compounds: number;
    total_targets: number;
    completed_analyses: number;
    ai_models_count: number;
    active_data_sources: number;
    total_api_requests: number;
    uptime_seconds: number;
  };
  ai_infrastructure: {
    active_model_name: string | null;
    model_version: string | null;
    deployment_status: string | null;
    validation_status: string | null;
    last_training_date: string | null;
    last_evaluation_date: string | null;
    dataset_version: string | null;
    prediction_service_health: string | null;
    running_training_jobs: number;
    failed_training_jobs: number;
  };
  research_stages: Array<{
    key: string;
    label: string;
    evidence_nature: string;
    status: string;
    records_processed: number;
    projects_done: number;
    projects_in_progress: number;
    projects_pending: number;
    failed_operations: number;
  }>;
  system_health: {
    backend_status: string;
    frontend_status: string;
    database_connected: boolean;
    db_latency_ms: number | null;
    uptime_seconds: number;
    cpu_usage_percent: number | null;
    memory_usage_percent: number | null;
    memory_used_gb: number | null;
    memory_total_gb: number | null;
    process_memory_mb: number | null;
    disk_usage_percent: number | null;
    disk_free_gb: number | null;
    disk_total_gb: number | null;
    total_api_requests: number;
    api_error_count: number;
    api_error_rate_percent: number;
    avg_api_response_ms: number | null;
    running_training_jobs: number;
    failed_training_jobs: number;
    external_sources_total: number;
    external_sources_reachable: number;
  };
  recent_activity: Array<{
    id: number;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    status_code: number;
    actor: string;
    details?: Record<string, unknown> | null;
    timestamp: string;
  }>;
  scientific_notice: string;
}

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "No data available";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatDateOrFallback(iso: string | null | undefined, fallback = "Not configured"): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleString();
}

export default function AdminOverviewPage() {
  const { data, isLoading, error, refetch, isFetching } = useQuery<OverviewResponse>({
    queryKey: ["admin-center-overview"],
    queryFn: () => apiFetch<OverviewResponse>("/admin-center/overview"),
    refetchInterval: 15000,
  });

  const summary = data?.summary_cards;
  const ai = data?.ai_infrastructure;
  const health = data?.system_health;

  return (
    <AdminShell
      title="Admin Control Center Overview"
      subtitle="Unified operational command over VeriDrug AI infrastructure, ML lifecycle, scientific pipelines, and governance"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh Telemetry
          </Button>
          <Link href="/admin/reports">
            <Button size="sm">
              Generate Admin Report
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      }
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && summary && ai && health && (
          <div className="space-y-6">
            {/* Scientific Boundary Banner */}
            <div className="flex flex-wrap items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-xs text-slate-700">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <div className="min-w-0 flex-1">
                <span className="font-semibold text-slate-900">Scientific Governance Boundary: </span>
                <span>{data.scientific_notice}</span>
              </div>
            </div>

            {/* A. Platform Summary Cards (10 metrics) */}
            <section>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                  A. Platform Summary Telemetry
                </h2>
                <span className="text-xs text-slate-500">Live PostgreSQL &amp; API Telemetry (auto-refresh 15s)</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <DashboardStatCard
                  label="Registered Users"
                  value={summary.total_users}
                  subtext={`${summary.active_users} active accounts`}
                  icon={<Users className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Active Users"
                  value={summary.active_users}
                  subtext="Enabled RBAC accounts"
                  icon={<CheckCircle2 className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Catalogued Diseases"
                  value={summary.total_diseases}
                  subtext="MONDO / Open Targets indexed"
                  icon={<Activity className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Compounds Indexed"
                  value={summary.total_compounds}
                  subtext="RDKit validated structures"
                  icon={<FlaskConical className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Biological Targets"
                  value={summary.total_targets}
                  subtext="Proteins & pathway targets"
                  icon={<Dna className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Completed Analyses"
                  value={summary.completed_analyses}
                  subtext="Finished DTI & report workflows"
                  icon={<Sparkles className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="AI / ML Models"
                  value={summary.ai_models_count}
                  subtext="Registered in Model Registry"
                  icon={<Server className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Active Data Sources"
                  value={summary.active_data_sources}
                  subtext="Configured scientific feeds"
                  icon={<Globe2 className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Total API Requests"
                  value={summary.total_api_requests}
                  subtext={`${health.api_error_rate_percent}% error rate`}
                  icon={<Webhook className="h-5 w-5" />}
                />
                <DashboardStatCard
                  label="Backend Uptime"
                  value={formatUptime(summary.uptime_seconds)}
                  subtext="Since FastAPI process boot"
                  icon={<Clock className="h-5 w-5" />}
                />
              </div>
            </section>

            {/* B. AI Infrastructure Overview + D. System Health */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <Card className="xl:col-span-6">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                  <div>
                    <CardTitle>B. AI &amp; ML Infrastructure Overview</CardTitle>
                    <CardDescription>Active DTI engine status, training history, and validation posture</CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href="/admin/models">
                      <Button variant="outline" size="sm">
                        Model Registry
                      </Button>
                    </Link>
                    <Link href="/admin/training">
                      <Button variant="outline" size="sm">
                        Training &amp; Jobs
                      </Button>
                    </Link>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-medium text-slate-500">Active Prediction Model</p>
                    <p className="mt-1 truncate text-sm font-bold text-slate-900">
                      {ai.active_model_name ?? "Not configured"}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Version: <span className="font-mono">{ai.model_version ?? "Not configured"}</span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-medium text-slate-500">Deployment &amp; Validation</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge variant={ai.deployment_status === "deployed" ? "emerald" : "amber"}>
                        {ai.deployment_status ?? "Not configured"}
                      </Badge>
                      <Badge variant={ai.validation_status === "validated" ? "teal" : "rose"}>
                        {ai.validation_status ?? "Unverified"}
                      </Badge>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-medium text-slate-500">Dataset Version</p>
                    <p className="mt-1 text-xs font-semibold text-slate-800">
                      {ai.dataset_version ?? "No data available"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-medium text-slate-500">Prediction Service Health</p>
                    <div className="mt-1">
                      <Badge variant={ai.prediction_service_health === "healthy" ? "emerald" : "amber"}>
                        {ai.prediction_service_health ?? "No data available"}
                      </Badge>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-medium text-slate-500">Last Training Date</p>
                    <p className="mt-1 text-xs font-medium text-slate-800">
                      {formatDateOrFallback(ai.last_training_date, "Not trained")}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-medium text-slate-500">Last Evaluation Date</p>
                    <p className="mt-1 text-xs font-medium text-slate-800">
                      {formatDateOrFallback(ai.last_evaluation_date, "No evaluation logged")}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-700">
                        Running Training Jobs:{" "}
                        <strong className="text-sky-700">{ai.running_training_jobs}</strong>
                      </span>
                      <span className="font-medium text-slate-700">
                        Failed Training Jobs:{" "}
                        <strong className={ai.failed_training_jobs > 0 ? "text-rose-700" : "text-slate-900"}>
                          {ai.failed_training_jobs}
                        </strong>
                      </span>
                      <Link
                        href="/admin/ml-ops"
                        className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                      >
                        Open AI &amp; ML Ops <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="xl:col-span-6">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                  <div>
                    <CardTitle>D. System Health &amp; Host Resources</CardTitle>
                    <CardDescription>Live backend, PostgreSQL connectivity, CPU, memory, and disk status</CardDescription>
                  </div>
                  <Link href="/admin/monitoring">
                    <Button variant="outline" size="sm">
                      Full Monitoring
                    </Button>
                  </Link>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <SystemHealthCard
                    title="FastAPI Backend"
                    status={health.backend_status}
                    metric={health.avg_api_response_ms !== null ? `${health.avg_api_response_ms} ms` : "Ready"}
                    detail="Avg API response time"
                  />
                  <SystemHealthCard
                    title="Next.js Frontend"
                    status={health.frontend_status}
                    metric="Serving"
                    detail="Port 3000 active UI"
                  />
                  <SystemHealthCard
                    title="PostgreSQL DB"
                    status={health.database_connected ? "connected" : "disconnected"}
                    metric={health.db_latency_ms !== null ? `${health.db_latency_ms} ms` : "No data"}
                    detail="SELECT 1 probe latency"
                  />
                  <SystemHealthCard
                    title="Server CPU"
                    status={(health.cpu_usage_percent ?? 0) < 85 ? "healthy" : "degraded"}
                    metric={health.cpu_usage_percent !== null ? `${health.cpu_usage_percent}%` : "Unavailable"}
                    detail="Host CPU utilization"
                  />
                  <SystemHealthCard
                    title="Host Memory"
                    status={(health.memory_usage_percent ?? 0) < 85 ? "healthy" : "degraded"}
                    metric={health.memory_usage_percent !== null ? `${health.memory_usage_percent}%` : "Unavailable"}
                    detail={
                      health.memory_used_gb !== null && health.memory_total_gb !== null
                        ? `${health.memory_used_gb} / ${health.memory_total_gb} GB`
                        : "Host RAM"
                    }
                  />
                  <SystemHealthCard
                    title="Disk Storage"
                    status={(health.disk_usage_percent ?? 0) < 90 ? "healthy" : "degraded"}
                    metric={health.disk_usage_percent !== null ? `${health.disk_usage_percent}%` : "Unavailable"}
                    detail={
                      health.disk_free_gb !== null ? `${health.disk_free_gb} GB free` : "Local volume"
                    }
                  />
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:col-span-2 lg:col-span-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-600">
                        API Error Rate:{" "}
                        <strong className="text-slate-900">{health.api_error_rate_percent}%</strong> (
                        {health.api_error_count} errors)
                      </span>
                      <span className="text-slate-600">
                        External Data Feeds:{" "}
                        <strong className="text-slate-900">
                          {health.external_sources_reachable} / {health.external_sources_total}
                        </strong>{" "}
                        reachable
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* C. 13-stage Research Platform Overview */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-teal-700" />
                    C. VeriDrug AI End-to-End Drug Discovery Workflow Status
                  </CardTitle>
                  <CardDescription>
                    13-stage pipeline distinguishing computational predictions from experimental validation
                  </CardDescription>
                </div>
                <Link href="/admin/pipeline">
                  <Button variant="outline" size="sm">
                    Inspect Pipeline Queue
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {data.research_stages.map((stage, idx) => (
                    <div
                      key={stage.key}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold text-slate-400">STAGE {idx + 1}</span>
                          <Badge
                            variant={
                              stage.evidence_nature === "experimental"
                                ? "emerald"
                                : stage.evidence_nature === "curated"
                                ? "teal"
                                : "indigo"
                            }
                          >
                            {stage.evidence_nature}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{stage.label}</p>
                      </div>
                      <div className="mt-3 space-y-1 border-t border-slate-200 pt-2 text-[11px] text-slate-600">
                        <div className="flex items-center justify-between">
                          <span>Status:</span>
                          <Badge variant={stage.status === "operational" ? "emerald" : "amber"}>
                            {stage.status}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Records processed:</span>
                          <strong className="text-slate-900">{stage.records_processed}</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Done / Active / Pending:</span>
                          <span className="font-mono text-slate-800">
                            {stage.projects_done} / {stage.projects_in_progress} / {stage.projects_pending}
                          </span>
                        </div>
                        {stage.failed_operations > 0 && (
                          <div className="flex items-center justify-between text-rose-700">
                            <span>Failed operations:</span>
                            <strong>{stage.failed_operations}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* E. Recent Activity */}
            <ActivityTimeline items={data.recent_activity} />
          </div>
        )}
      </StateWrapper>
    </AdminShell>
  );
}
