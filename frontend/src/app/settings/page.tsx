"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cpu, Lock, ShieldCheck } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface SettingsResp {
  app_name: string;
  environment: string;
  historical_tb_cutoff_date: string;
  enable_external_live_apis: boolean;
  enable_esm2_embeddings: boolean;
  rate_limit_requests_per_minute: number;
  jwt_algorithm: string;
  access_token_expire_minutes: number;
}

interface AuditItem {
  id: number;
  user_id?: number | null;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  status_code: number;
  details: Record<string, unknown>;
  created_at: string;
}

export default function SettingsPage() {
  const qc = useQueryClient();
  const { user } = useAuth();

  const { data: settings, isLoading: sLoading } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => apiFetch<SettingsResp>("/admin/settings"),
  });

  const auditEndpoint = user?.role === "admin" ? "/admin/audit-logs" : "/admin/audit-logs/me";
  const { data: logs, isLoading: lLoading, error: lError } = useQuery({
    queryKey: ["audit-logs", user?.role, user?.id],
    queryFn: () => apiFetch<AuditItem[]>(auditEndpoint),
    enabled: Boolean(user),
    retry: false,
  });

  const retrainMut = useMutation({
    mutationFn: () => apiFetch("/ml/train", { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ml-models"] });
      void qc.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  return (
    <AppShell
      title="Platform Settings & Security Audit Logs"
      subtitle="Runtime environment configuration, role-based access enforcement, and traceable activity logs"
    >
      <StateWrapper isLoading={sLoading} isEmpty={!settings}>
        {settings && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <CardTitle>Runtime Configuration (Non-Secret Policy Readout)</CardTitle>
                  <CardDescription>Secrets and JWT signing keys are never exposed via API or frontend</CardDescription>
                </div>
                <Badge variant="teal">{settings.environment}</Badge>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">Historical TB Cutoff</p>
                <p className="mt-1 font-bold text-indigo-800">{settings.historical_tb_cutoff_date}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">Rate Limit Policy</p>
                <p className="mt-1 font-bold">{settings.rate_limit_requests_per_minute} req / min / IP</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-slate-500">ESM-2 Protein Embeddings</p>
                <p className="mt-1 font-bold">{settings.enable_esm2_embeddings ? "Enabled" : "Disabled (AAC + PhysChem active)"}</p>
              </div>
            </CardContent>
          </Card>
        )}
      </StateWrapper>

      {user?.role === "admin" && (
        <Card className="border-indigo-200 bg-indigo-50/30">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Administrator Governance Controls</CardTitle>
                <CardDescription>Only admin accounts may retrain production ML artifacts</CardDescription>
              </div>
              <Button size="sm" variant="secondary" onClick={() => retrainMut.mutate()} disabled={retrainMut.isPending}>
                <Cpu className="h-4 w-4" />
                {retrainMut.isPending ? "Retraining..." : "Trigger ML Retrain"}
              </Button>
            </div>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Audit Logs ({user?.role === "admin" ? "All Platform Events" : "My Account Events"})</CardTitle>
              <CardDescription>Authentication, project creation, report generation, and admin governance events</CardDescription>
            </div>
            {user ? <ShieldCheck className="h-5 w-5 text-emerald-700" /> : <Lock className="h-5 w-5 text-slate-400" />}
          </div>
        </CardHeader>
        <CardContent>
          {!user ? (
            <p className="text-xs text-slate-500">
              Sign in on the Researcher Profile page to inspect your personal or administrator audit logs.
            </p>
          ) : (
            <StateWrapper isLoading={lLoading} error={lError as Error | null} isEmpty={!logs || logs.length === 0}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Resource</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs?.map((a) => (
                      <tr key={a.id} className="border-b border-slate-100">
                        <td className="py-2 pr-3 font-mono font-semibold">{a.action}</td>
                        <td className="py-2 pr-3">{a.resource_type} {a.resource_id ? `#${a.resource_id}` : ""}</td>
                        <td className="py-2 pr-3">
                          <Badge variant={a.status_code < 400 ? "emerald" : "rose"}>{a.status_code}</Badge>
                        </td>
                        <td className="py-2 text-slate-500">{a.created_at}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </StateWrapper>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
