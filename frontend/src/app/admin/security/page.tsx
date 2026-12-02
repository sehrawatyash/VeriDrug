"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, RefreshCw, Search, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { DashboardStatCard } from "@/components/admin/AdminWidgets";
import { ConfirmationDialog } from "@/components/admin/ConfirmationDialog";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui/primitives";
import { apiFetch, downloadAuthenticatedFile } from "@/lib/api";

interface SessionRow {
  id: number;
  user_id: number;
  email: string;
  role: string;
  ip_address?: string | null;
  user_agent?: string | null;
  is_revoked: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

interface AuditRow {
  id: number;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  status_code: number;
  actor: string;
  ip_address?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface SecurityOverviewResponse {
  failed_login_count: number;
  active_session_count: number;
  role_changes_count: number;
  active_sessions: SessionRow[];
  audit_logs: AuditRow[];
}

export default function AdminSecurityPage() {
  const qc = useQueryClient();
  const [actionFilter, setActionFilter] = useState("");
  const [revokeTarget, setRevokeTarget] = useState<SessionRow | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery<SecurityOverviewResponse>({
    queryKey: ["admin-center-security", actionFilter],
    queryFn: () =>
      apiFetch<SecurityOverviewResponse>(
        `/admin-center/security/overview?action_filter=${encodeURIComponent(actionFilter)}`
      ),
  });

  const revokeMut = useMutation({
    mutationFn: (sessionId: number) =>
      apiFetch<{ id: number; is_revoked: boolean }>(`/admin-center/security/sessions/${sessionId}/revoke`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      setNotice({ kind: "ok", text: `Session #${res.id} revoked immediately.` });
      setRevokeTarget(null);
      qc.invalidateQueries({ queryKey: ["admin-center-security"] });
    },
    onError: (err: Error) => {
      setNotice({ kind: "err", text: err.message });
      setRevokeTarget(null);
    },
  });

  const handleExport = async (format: "csv" | "json") => {
    try {
      await downloadAuthenticatedFile(
        `/admin-center/security/audit-export?format=${format}`,
        `veridrug_audit_logs.${format}`
      );
      setNotice({ kind: "ok", text: `Exported audit logs as ${format.toUpperCase()}.` });
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Export failed" });
    }
  };

  return (
    <AdminShell
      title="Security Operations & Audit Ledger"
      subtitle="Monitor authentication attempts, terminate active JWT sessions via jti revocation, and export immutable audit logs"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => handleExport("csv")}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button size="sm" onClick={() => handleExport("json")}>
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
        </div>
      }
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && (
          <div className="space-y-6">
            {notice && (
              <div
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
                  notice.kind === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-200 bg-rose-50 text-rose-900"
                }`}
              >
                <span>{notice.text}</span>
                <button type="button" onClick={() => setNotice(null)} className="font-semibold underline">
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <DashboardStatCard
                label="Active JWT Sessions"
                value={data.active_session_count}
                subtext="Live non-revoked tokens"
                icon={<KeyRound className="h-5 w-5" />}
              />
              <DashboardStatCard
                label="Failed Logins Observed"
                value={data.failed_login_count}
                subtext="Recent invalid credential attempts"
                icon={<ShieldAlert className="h-5 w-5" />}
              />
              <DashboardStatCard
                label="Role / Access Changes"
                value={data.role_changes_count}
                subtext="RBAC mutations in recent logs"
                icon={<ShieldCheck className="h-5 w-5" />}
              />
              <DashboardStatCard
                label="Audited Events Loaded"
                value={data.audit_logs.length}
                subtext="Latest security trail entries"
                icon={<ShieldCheck className="h-5 w-5" />}
              />
            </div>

            {/* Active Sessions */}
            <Card>
              <CardHeader>
                <CardTitle>Active &amp; Recent Authenticated Sessions</CardTitle>
                <CardDescription>
                  Terminating a session marks UserSession.is_revoked=true so subsequent API calls with that JWT receive 401
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[740px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">User &amp; Role</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Client Origin</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">State</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Last Seen / Expires</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.active_sessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">{s.email}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            Session #{s.id} · {s.role}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          <p className="font-mono">{s.ip_address || "Local / unknown"}</p>
                          <p className="max-w-xs truncate">{s.user_agent || "N/A"}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge variant={s.is_revoked ? "rose" : "emerald"}>
                            {s.is_revoked ? "Revoked" : "Active"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          <p>Seen: {new Date(s.last_seen_at).toLocaleString()}</p>
                          <p>Exp: {new Date(s.expires_at).toLocaleString()}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {!s.is_revoked && (
                            <Button size="sm" variant="danger" onClick={() => setRevokeTarget(s)}>
                              <XCircle className="h-3.5 w-3.5" />
                              Terminate Session
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Audit Logs */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
                <div>
                  <CardTitle>Administrative &amp; Access Audit Trail</CardTitle>
                  <CardDescription>Immutable log of authentication, data imports, model deployments, and RBAC changes</CardDescription>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    value={actionFilter}
                    onChange={(e) => setActionFilter(e.target.value)}
                    placeholder="Filter by action (e.g. login, model)..."
                    className="pl-9"
                  />
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Action</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Resource</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Actor</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">HTTP</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.audit_logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-900">
                          {log.action}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">
                          {log.resource_type}
                          {log.resource_id ? ` #${log.resource_id}` : ""}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{log.actor}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge variant={log.status_code < 400 ? "emerald" : "rose"}>
                            {log.status_code}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <ConfirmationDialog
              open={Boolean(revokeTarget)}
              title={revokeTarget ? `Terminate JWT Session #${revokeTarget.id}?` : ""}
              description={
                revokeTarget
                  ? `Immediately revokes access token issued to ${revokeTarget.email} (${revokeTarget.ip_address || "local"}).`
                  : ""
              }
              confirmLabel="Terminate Session"
              danger
              loading={revokeMut.isPending}
              onCancel={() => setRevokeTarget(null)}
              onConfirm={() => revokeTarget && revokeMut.mutate(revokeTarget.id)}
            />
          </div>
        )}
      </StateWrapper>
    </AdminShell>
  );
}
