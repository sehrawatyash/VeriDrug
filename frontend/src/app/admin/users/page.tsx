"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, RefreshCw, Search, ShieldCheck, Users } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { ConfirmationDialog } from "@/components/admin/ConfirmationDialog";
import { StateWrapper } from "@/components/science/StateWrapper";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface AdminUserRow {
  id: number;
  email: string;
  full_name: string;
  organization: string;
  role: string;
  is_active: boolean;
  research_focus?: string | null;
  activity_count: number;
  last_login_at?: string | null;
  created_at: string;
}

interface UsersResponse {
  roles: string[];
  users: AdminUserRow[];
}

export default function AdminUsersPage() {
  const qc = useQueryClient();
  const [searchQ, setSearchQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  // Create form
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newOrg, setNewOrg] = useState("VeriDrug Research Lab");
  const [newRole, setNewRole] = useState("researcher");
  const [newPassword, setNewPassword] = useState("");
  const [newFocus, setNewFocus] = useState("");

  // Toggle confirmation + password reset modal
  const [toggleTarget, setToggleTarget] = useState<AdminUserRow | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPass, setResetPass] = useState("");
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery<UsersResponse>({
    queryKey: ["admin-center-users", searchQ, roleFilter],
    queryFn: () =>
      apiFetch<UsersResponse>(
        `/admin-center/users?q=${encodeURIComponent(searchQ)}&role=${encodeURIComponent(roleFilter)}`
      ),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch<{ id: number; email: string }>("/admin-center/users", {
        method: "POST",
        body: JSON.stringify({
          email: newEmail,
          full_name: newName,
          organization: newOrg,
          role: newRole,
          password: newPassword,
          research_focus: newFocus || undefined,
        }),
      }),
    onSuccess: (res) => {
      setBanner({ kind: "ok", text: `Created user account ${res.email}.` });
      setShowCreate(false);
      setNewEmail("");
      setNewName("");
      setNewPassword("");
      setNewFocus("");
      qc.invalidateQueries({ queryKey: ["admin-center-users"] });
    },
    onError: (err: Error) => setBanner({ kind: "err", text: err.message }),
  });

  const patchMut = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: { role?: string; is_active?: boolean } }) =>
      apiFetch<{ message?: string }>(`/admin-center/users/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setBanner({ kind: "ok", text: "User role/activation state updated and audited." });
      setToggleTarget(null);
      qc.invalidateQueries({ queryKey: ["admin-center-users"] });
    },
    onError: (err: Error) => {
      setBanner({ kind: "err", text: err.message });
      setToggleTarget(null);
    },
  });

  const resetMut = useMutation({
    mutationFn: ({ id, password }: { id: number; password: string }) =>
      apiFetch<{ id: number; status: string; sessions_revoked: number }>(
        `/admin-center/users/${id}/reset-access`,
        {
          method: "POST",
          body: JSON.stringify({ new_password: password }),
        }
      ),
    onSuccess: (res) => {
      setBanner({
        kind: "ok",
        text: `Password updated (${res.status}); revoked ${res.sessions_revoked} active session(s).`,
      });
      setResetTarget(null);
      setResetPass("");
    },
    onError: (err: Error) => setBanner({ kind: "err", text: err.message }),
  });

  const roles = data?.roles ?? ["super_admin", "admin", "researcher", "scientist", "viewer"];
  const users = data?.users ?? [];

  return (
    <AdminShell
      title="Users & Role-Based Access Control (RBAC)"
      subtitle="Manage 5-tier access roles (super_admin, admin, researcher, scientist, viewer), provision accounts, deactivate users, and reset credentials"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            Add User
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {banner && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
              banner.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {showCreate && (
          <Card className="border-teal-200">
            <CardHeader>
              <CardTitle>Create Authorized User Account</CardTitle>
              <CardDescription>Assigns an explicit RBAC tier with bcrypt password hashing</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createMut.mutate();
                }}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                  <Input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="scientist@veridrug.org"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
                  <Input required value={newName} onChange={(e) => setNewName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Organization</label>
                  <Input required value={newOrg} onChange={(e) => setNewOrg(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">RBAC Role</label>
                  <Select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Initial Password (min 8 chars)</label>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Research Focus (optional)</label>
                  <Input value={newFocus} onChange={(e) => setNewFocus(e.target.value)} />
                </div>
                <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={createMut.isPending}>
                    {createMut.isPending ? "Creating..." : "Create Account"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 pt-5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search by email, name, or organization..."
                className="pl-9"
              />
            </div>
            <Select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full sm:w-52"
              aria-label="Filter role"
            >
              <option value="">All Roles</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </CardContent>
        </Card>

        <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={users.length === 0}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-teal-700" />
                User Directory &amp; Role Assignment ({users.length})
              </CardTitle>
              <CardDescription>
                Role changes update JWT permissions and invalidate revoked accounts via token_version enforcement
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">User</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Organization / Focus</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Role Assignment</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Status</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Activity / Last Login</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{u.full_name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <p>{u.organization}</p>
                        {u.research_focus && <p className="text-[11px] text-slate-500">{u.research_focus}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <Select
                          value={u.role}
                          onChange={(e) => patchMut.mutate({ id: u.id, payload: { role: e.target.value } })}
                          aria-label={`Change role for ${u.email}`}
                          className="h-8 w-36 text-xs"
                        >
                          {roles.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <Badge variant={u.is_active ? "emerald" : "rose"}>
                          {u.is_active ? "Active" : "Deactivated"}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-slate-600">
                        <p>{u.activity_count} audit events</p>
                        <p>{u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "Never logged in"}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant={u.is_active ? "danger" : "primary"}
                            onClick={() => setToggleTarget(u)}
                          >
                            {u.is_active ? "Deactivate" : "Reactivate"}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setResetTarget(u)}>
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset Password
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </StateWrapper>

        <ConfirmationDialog
          open={Boolean(toggleTarget)}
          title={toggleTarget ? `${toggleTarget.is_active ? "Deactivate" : "Reactivate"} ${toggleTarget.email}?` : ""}
          description={
            toggleTarget?.is_active
              ? "Deactivating increments token_version and immediately blocks active API sessions for this account."
              : "Reactivating restores platform access under the assigned RBAC role."
          }
          confirmLabel={toggleTarget?.is_active ? "Deactivate Account" : "Reactivate Account"}
          danger={Boolean(toggleTarget?.is_active)}
          loading={patchMut.isPending}
          onCancel={() => setToggleTarget(null)}
          onConfirm={() => {
            if (!toggleTarget) return;
            patchMut.mutate({ id: toggleTarget.id, payload: { is_active: !toggleTarget.is_active } });
          }}
        />

        {resetTarget && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <Card className="w-full max-w-md bg-white shadow-2xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-teal-700" />
                  Reset Access Password: {resetTarget.email}
                </CardTitle>
                <CardDescription>
                  Updates password hash, increments token_version, and revokes existing active JWT sessions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    resetMut.mutate({ id: resetTarget.id, password: resetPass });
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      New Password (minimum 8 characters)
                    </label>
                    <Input
                      type="password"
                      required
                      minLength={8}
                      value={resetPass}
                      onChange={(e) => setResetPass(e.target.value)}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => setResetTarget(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={resetMut.isPending}>
                      {resetMut.isPending ? "Resetting..." : "Reset & Revoke Sessions"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
