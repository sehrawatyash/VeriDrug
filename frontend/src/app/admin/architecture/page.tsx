"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Layers, RefreshCw, Server, Settings } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, cn } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface ArchitectureComponent {
  id: string;
  layer: string;
  name: string;
  purpose: string;
  status: string;
  version: string;
  dependencies: string[];
  last_health_check: string;
  endpoints: string[];
  errors: Array<{ path: string; status: number; detail: string; at: string }>;
}

interface ArchitectureResponse {
  flow: string[];
  components: ArchitectureComponent[];
}

export default function AdminArchitecturePage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, isLoading, error, refetch, isFetching } = useQuery<ArchitectureResponse>({
    queryKey: ["admin-center-architecture"],
    queryFn: () => apiFetch<ArchitectureResponse>("/admin-center/architecture"),
  });

  const components = data?.components ?? [];
  const activeComponent =
    components.find((c) => c.id === selectedId) ?? (components.length > 0 ? components[0] : null);

  return (
    <AdminShell
      title="Software Architecture Inspector"
      subtitle="Interactive component dependency map, version inventory, health probes, and module configuration links"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Re-check Health
          </Button>
          <Link href="/admin/settings">
            <Button size="sm">
              <Settings className="h-3.5 w-3.5" />
              Module Settings
            </Button>
          </Link>
        </div>
      }
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && (
          <div className="space-y-6">
            {/* End-to-End Architecture Flow Diagram */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-teal-700" />
                  End-to-End VeriDrug AI Execution Flow
                </CardTitle>
                <CardDescription>
                  Click any platform tier below to inspect live service dependencies, active endpoints, and error logs
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-center gap-2">
                  {data.flow.map((stepName, index) => {
                    const matched = components.find(
                      (c) =>
                        c.id.toLowerCase() === stepName.toLowerCase() ||
                        c.layer.toLowerCase().includes(stepName.toLowerCase()) ||
                        c.name.toLowerCase().includes(stepName.toLowerCase())
                    );
                    const isSelected = matched && activeComponent?.id === matched.id;
                    return (
                      <React.Fragment key={`${stepName}-${index}`}>
                        <button
                          type="button"
                          onClick={() => matched && setSelectedId(matched.id)}
                          className={cn(
                            "flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-all",
                            isSelected
                              ? "border-teal-600 bg-teal-50 text-teal-950 shadow-sm ring-2 ring-teal-500/20"
                              : "border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300 hover:bg-white"
                          )}
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                            {index + 1}
                          </span>
                          <span>{stepName}</span>
                        </button>
                        {index < data.flow.length - 1 && (
                          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Grid: Components Directory + Detail Drawer */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5">
                {components.map((comp) => {
                  const selected = activeComponent?.id === comp.id;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => setSelectedId(comp.id)}
                      className={cn(
                        "w-full rounded-xl border p-4 text-left transition-all",
                        selected
                          ? "border-teal-600 bg-white shadow-sm ring-2 ring-teal-600/15"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          {comp.layer}
                        </span>
                        <Badge variant={comp.status === "healthy" || comp.status === "operational" ? "emerald" : "amber"}>
                          {comp.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm font-bold text-slate-900">{comp.name}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{comp.purpose}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span className="font-mono">v{comp.version}</span>
                        <span>{comp.dependencies.length} deps</span>
                        <span>{comp.endpoints.length} endpoints</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-7">
                {activeComponent && (
                  <Card className="sticky top-20">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                            {activeComponent.layer}
                          </span>
                          <CardTitle className="mt-1 flex items-center gap-2 text-base">
                            <Server className="h-4 w-4 text-slate-700" />
                            {activeComponent.name}
                          </CardTitle>
                        </div>
                        <Badge
                          variant={
                            activeComponent.status === "healthy" || activeComponent.status === "operational"
                              ? "emerald"
                              : "amber"
                          }
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {activeComponent.status}
                        </Badge>
                      </div>
                      <CardDescription>{activeComponent.purpose}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[11px] text-slate-500">Component Version</p>
                          <p className="mt-0.5 font-mono font-semibold text-slate-900">
                            {activeComponent.version}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[11px] text-slate-500">Last Health Probe</p>
                          <p className="mt-0.5 font-medium text-slate-900">
                            {new Date(activeComponent.last_health_check).toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 font-semibold text-slate-800">Upstream &amp; Downstream Dependencies</p>
                        {activeComponent.dependencies.length === 0 ? (
                          <p className="text-slate-500">None reported</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {activeComponent.dependencies.map((dep) => (
                              <Badge key={dep} variant="neutral">
                                {dep}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <p className="mb-1.5 font-semibold text-slate-800">Active Routes / Subsystems</p>
                        {activeComponent.endpoints.length === 0 ? (
                          <p className="text-slate-500">No endpoints listed</p>
                        ) : (
                          <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                            {activeComponent.endpoints.map((ep) => (
                              <div key={ep} className="truncate">
                                {ep}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <p className="mb-1.5 font-semibold text-slate-800">Recent Module Errors</p>
                        {activeComponent.errors.length === 0 ? (
                          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-emerald-800">
                            Zero recent HTTP 4xx/5xx faults observed on this component.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {activeComponent.errors.map((err, i) => (
                              <div
                                key={`${err.path}-${i}`}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900"
                              >
                                <div className="flex justify-between font-mono font-semibold">
                                  <span>{err.path}</span>
                                  <span>HTTP {err.status}</span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-rose-700">{err.detail}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </div>
        )}
      </StateWrapper>
    </AdminShell>
  );
}
