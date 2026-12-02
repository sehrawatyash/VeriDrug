"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, RefreshCw, Search, ShieldAlert, Webhook } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { DashboardStatCard } from "@/components/admin/AdminWidgets";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface ApiEndpointInfo {
  name: string;
  methods: string[];
  route: string;
  description: string;
  auth_required: boolean;
  status: string;
  requests_count: number;
  avg_latency_ms?: number | null;
  last_used_at?: string | null;
}

interface ApisResponse {
  total_requests: number;
  failed_requests: number;
  auth_failures: number;
  rate_limit_rpm: number;
  external_apis_enabled: boolean;
  endpoints: ApiEndpointInfo[];
}

export default function AdminApisPage() {
  const [searchQ, setSearchQ] = useState("");
  const { data, isLoading, error, refetch, isFetching } = useQuery<ApisResponse>({
    queryKey: ["admin-center-apis"],
    queryFn: () => apiFetch<ApisResponse>("/admin-center/apis"),
  });

  const filteredEndpoints = (data?.endpoints ?? []).filter((ep) => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return true;
    return (
      ep.route.toLowerCase().includes(q) ||
      ep.name.toLowerCase().includes(q) ||
      ep.description.toLowerCase().includes(q)
    );
  });

  return (
    <AdminShell
      title="API Registry & External Integrations"
      subtitle="Live FastAPI route inventory, JWT auth requirements, rate-limit policy, request counts, and response latencies"
      actions={
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh Telemetry
        </Button>
      }
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <DashboardStatCard
                label="Total Observed Requests"
                value={data.total_requests}
                subtext="Recorded via telemetry middleware"
                icon={<Webhook className="h-5 w-5" />}
              />
              <DashboardStatCard
                label="Failed API Responses"
                value={data.failed_requests}
                subtext="HTTP >= 400 status codes"
                icon={<ShieldAlert className="h-5 w-5" />}
              />
              <DashboardStatCard
                label="Auth Failures (401/403)"
                value={data.auth_failures}
                subtext="Blocked unauthenticated/unauthorized calls"
                icon={<KeyRound className="h-5 w-5" />}
              />
              <DashboardStatCard
                label="Rate Limit Quota"
                value={`${data.rate_limit_rpm} req/min`}
                subtext={`External APIs: ${data.external_apis_enabled ? "Enabled" : "Disabled"}`}
                icon={<Webhook className="h-5 w-5" />}
              />
            </div>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
                <div>
                  <CardTitle>FastAPI Route Catalog ({filteredEndpoints.length} routes)</CardTitle>
                  <CardDescription>Extracted live from FastAPI OpenAPI schema and paired with request logs</CardDescription>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Filter routes or methods..."
                    className="pl-9"
                  />
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Methods</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Endpoint Route</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Auth Gate</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Calls</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Avg Latency</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Last Used</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEndpoints.map((ep, idx) => (
                      <tr key={`${ep.route}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {ep.methods.map((m) => (
                              <Badge key={m} variant={m === "GET" ? "teal" : m === "POST" ? "indigo" : "amber"}>
                                {m}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-mono font-semibold text-slate-900">{ep.route}</p>
                          <p className="text-[11px] text-slate-500">{ep.name}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge variant={ep.auth_required ? "emerald" : "neutral"}>
                            {ep.auth_required ? "Bearer JWT" : "Public"}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-800">
                          {ep.requests_count}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-700">
                          {ep.avg_latency_ms !== null && ep.avg_latency_ms !== undefined
                            ? `${ep.avg_latency_ms} ms`
                            : "–"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                          {ep.last_used_at ? new Date(ep.last_used_at).toLocaleString() : "Unused"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AdminShell>
  );
}
