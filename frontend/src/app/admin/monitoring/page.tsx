"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Cpu, Database, HardDrive, RefreshCw, Zap } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AdminShell } from "@/components/admin/AdminShell";
import { SystemHealthCard } from "@/components/admin/AdminWidgets";
import { StateWrapper } from "@/components/science/StateWrapper";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ProgressBar,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface MonitoringResponse {
  metrics: {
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
  model_inference_latency_ms: number | string;
  endpoint_performance: Array<{
    path: string;
    calls: number;
    avg_ms: number;
    max_ms: number;
  }>;
  recent_requests: Array<{
    id: number;
    method: string;
    path: string;
    status_code: number;
    latency_ms: number;
    created_at: string;
  }>;
}

export default function AdminMonitoringPage() {
  const [autoPoll, setAutoPoll] = useState(true);
  const { data, isLoading, error, refetch, isFetching } = useQuery<MonitoringResponse>({
    queryKey: ["admin-center-monitoring"],
    queryFn: () => apiFetch<MonitoringResponse>("/admin-center/monitoring"),
    refetchInterval: autoPoll ? 10000 : false,
  });

  const m = data?.metrics;

  return (
    <AdminShell
      title="System Telemetry & Host Monitoring"
      subtitle="Live host CPU/memory/disk metrics, PostgreSQL latency probes, endpoint latency percentiles, and recent request logs"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={autoPoll ? "primary" : "outline"}
            size="sm"
            onClick={() => setAutoPoll((v) => !v)}
          >
            <Activity className="h-3.5 w-3.5" />
            {autoPoll ? "Auto-Refresh 10s On" : "Auto-Refresh Paused"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Sample Now
          </Button>
        </div>
      }
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && m && (
          <div className="space-y-6">
            {/* Key Health Row */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <SystemHealthCard
                title="Database Probe"
                status={m.database_connected ? "connected" : "disconnected"}
                metric={m.db_latency_ms !== null ? `${m.db_latency_ms} ms` : "No data"}
                detail="Live SELECT 1 round-trip"
              />
              <SystemHealthCard
                title="Model Inference Avg"
                status="healthy"
                metric={
                  typeof data.model_inference_latency_ms === "number"
                    ? `${data.model_inference_latency_ms} ms`
                    : String(data.model_inference_latency_ms || "No data available")
                }
                detail="XGBoost / DTI active model latency"
              />
              <SystemHealthCard
                title="API Error Rate"
                status={m.api_error_rate_percent < 5 ? "healthy" : "degraded"}
                metric={`${m.api_error_rate_percent}%`}
                detail={`${m.api_error_count} errors across ${m.total_api_requests} calls`}
              />
              <SystemHealthCard
                title="FastAPI RSS Memory"
                status="healthy"
                metric={m.process_memory_mb !== null ? `${m.process_memory_mb} MB` : "Unavailable"}
                detail={`External feeds: ${m.external_sources_reachable}/${m.external_sources_total} reachable`}
              />
            </div>

            {/* Host Resource Gauges */}
            <Card>
              <CardHeader>
                <CardTitle>Host Compute, Memory &amp; Storage Utilization (psutil live)</CardTitle>
                <CardDescription>Measured directly from operating system telemetry on the backend host</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-5 md:grid-cols-3">
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <Cpu className="h-4 w-4 text-sky-700" />
                      CPU Utilization
                    </span>
                    <span className="font-mono text-slate-900">
                      {m.cpu_usage_percent !== null ? `${m.cpu_usage_percent}%` : "Not available"}
                    </span>
                  </div>
                  <ProgressBar value={m.cpu_usage_percent ?? 0} />
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <Zap className="h-4 w-4 text-teal-700" />
                      Memory Usage
                    </span>
                    <span className="font-mono text-slate-900">
                      {m.memory_usage_percent !== null ? `${m.memory_usage_percent}%` : "Not available"}
                    </span>
                  </div>
                  <ProgressBar value={m.memory_usage_percent ?? 0} />
                  <p className="text-[11px] text-slate-500">
                    {m.memory_used_gb !== null && m.memory_total_gb !== null
                      ? `${m.memory_used_gb} GB used of ${m.memory_total_gb} GB`
                      : "Host RAM details unavailable"}
                  </p>
                </div>

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <HardDrive className="h-4 w-4 text-indigo-700" />
                      Disk Volume
                    </span>
                    <span className="font-mono text-slate-900">
                      {m.disk_usage_percent !== null ? `${m.disk_usage_percent}%` : "Not available"}
                    </span>
                  </div>
                  <ProgressBar value={m.disk_usage_percent ?? 0} />
                  <p className="text-[11px] text-slate-500">
                    {m.disk_free_gb !== null && m.disk_total_gb !== null
                      ? `${m.disk_free_gb} GB free of ${m.disk_total_gb} GB`
                      : "Disk details unavailable"}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Endpoint Latency Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Endpoint Response Latency Profile (ms)</CardTitle>
                <CardDescription>Average and maximum observed HTTP response durations by route</CardDescription>
              </CardHeader>
              <CardContent>
                {data.endpoint_performance.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No API telemetry captured yet. Navigate routes or submit API requests to populate metrics.
                  </p>
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.endpoint_performance.slice(0, 12).map((ep) => ({
                          ...ep,
                          shortPath: ep.path.replace("/api/v1", ""),
                        }))}
                        margin={{ top: 10, right: 16, left: 4, bottom: 52 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis
                          dataKey="shortPath"
                          tick={{ fontSize: 10, fill: "#475569" }}
                          angle={-25}
                          textAnchor="end"
                          interval={0}
                          height={60}
                        />
                        <YAxis tick={{ fontSize: 11, fill: "#475569" }} unit="ms" />
                        <Tooltip />
                        <Bar dataKey="avg_ms" name="Avg Latency (ms)" fill="#0f766e" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="max_ms" name="Max Latency (ms)" fill="#0369a1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Recent API Requests Table */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-teal-700" />
                  Recent API Request Telemetry Log
                </CardTitle>
                <CardDescription>Most recent recorded requests with status codes and execution latency</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                {data.recent_requests.length === 0 ? (
                  <p className="text-xs text-slate-500">No requests recorded yet.</p>
                ) : (
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="whitespace-nowrap px-3 py-2 font-semibold">Method</th>
                        <th className="whitespace-nowrap px-3 py-2 font-semibold">Path</th>
                        <th className="whitespace-nowrap px-3 py-2 font-semibold">Status</th>
                        <th className="whitespace-nowrap px-3 py-2 font-semibold">Latency</th>
                        <th className="whitespace-nowrap px-3 py-2 font-semibold">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.recent_requests.map((req) => (
                        <tr key={req.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-slate-800">
                            {req.method}
                          </td>
                          <td className="max-w-md truncate px-3 py-2 font-mono text-slate-700">{req.path}</td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <Badge variant={req.status_code < 400 ? "emerald" : "rose"}>
                              {req.status_code}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-700">
                            {req.latency_ms.toFixed(1)} ms
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                            {new Date(req.created_at).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AdminShell>
  );
}
