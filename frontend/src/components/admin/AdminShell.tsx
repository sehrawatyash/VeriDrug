"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileSpreadsheet,
  FlaskConical,
  GitBranch,
  Globe2,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Play,
  Plus,
  Search,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  Webhook,
  X,
} from "lucide-react";

import { ADMIN_NAV_ITEMS } from "./adminNav";
import { Badge, Button, Card, CardContent, Input, cn } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const ICON_MAP: Record<string, React.ReactNode> = {
  overview: <LayoutDashboard className="h-4 w-4 shrink-0" />,
  architecture: <Layers className="h-4 w-4 shrink-0" />,
  ml_ops: <Cpu className="h-4 w-4 shrink-0" />,
  data: <Database className="h-4 w-4 shrink-0" />,
  models: <Server className="h-4 w-4 shrink-0" />,
  training: <Play className="h-4 w-4 shrink-0" />,
  pipeline: <GitBranch className="h-4 w-4 shrink-0" />,
  sources: <Globe2 className="h-4 w-4 shrink-0" />,
  apis: <Webhook className="h-4 w-4 shrink-0" />,
  users: <Users className="h-4 w-4 shrink-0" />,
  company: <Building2 className="h-4 w-4 shrink-0" />,
  security: <KeyRound className="h-4 w-4 shrink-0" />,
  monitoring: <Activity className="h-4 w-4 shrink-0" />,
  reports: <FileSpreadsheet className="h-4 w-4 shrink-0" />,
  settings: <Settings className="h-4 w-4 shrink-0" />,
};

interface NotifResp {
  unread_count: number;
  items: Array<{
    id: number;
    severity: string;
    title: string;
    message: string;
    related_resource?: string;
    is_read: boolean;
    created_at: string;
  }>;
}

interface SearchResp {
  results: Array<{ type: string; title: string; subtitle: string; href: string }>;
}

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, loading, logout } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [nowText, setNowText] = useState("");

  const isAdmin = Boolean(user && (user.role === "admin" || user.role === "super_admin"));

  useEffect(() => {
    const updateClock = () => {
      setNowText(
        new Date().toLocaleString(undefined, {
          month: "short",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname || "/admin")}`);
    }
  }, [loading, user, pathname, router]);

  const { data: notifs } = useQuery({
    queryKey: ["admin-notifications"],
    queryFn: () => apiFetch<NotifResp>("/admin-center/notifications"),
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const { data: searchData } = useQuery({
    queryKey: ["admin-search", searchQ],
    queryFn: () => apiFetch<SearchResp>(`/admin-center/search?q=${encodeURIComponent(searchQ)}`),
    enabled: isAdmin && searchQ.trim().length >= 2,
  });

  const markReadMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/admin-center/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06101F] text-slate-300">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
          <span>{loading ? "Verifying administrator credentials..." : "Redirecting to login..."}</span>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <Card className="w-full max-w-md border-rose-300 bg-white">
          <CardContent className="space-y-4 pt-6 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
            <h1 className="text-lg font-bold text-slate-900">Administrator Access Required</h1>
            <p className="text-xs text-slate-600">
              Your account (<code>{user.email}</code>, role <strong>{user.role}</strong>) does not hold{" "}
              <code>admin</code> or <code>super_admin</code> privileges required for the VeriDrug AI Admin Control Center.
            </p>
            <div className="flex justify-center gap-2">
              <Link href="/dashboard">
                <Button size="sm">Go to Researcher Dashboard</Button>
              </Link>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  logout();
                  router.replace("/login");
                }}
              >
                Switch Account
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const sidebarBody = (
    <div className="flex h-full flex-col border-r border-slate-800/80 bg-[#071326] text-slate-200">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 px-3.5 py-3.5">
        <Link href="/admin" className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow">
            <FlaskConical className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold tracking-tight text-white">VeriDrug AI</span>
                <span className="rounded bg-cyan-950 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300 border border-cyan-800/60">
                  ADMIN
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">Enterprise Control</p>
            </div>
          )}
        </Link>
        <button
          type="button"
          aria-label="Toggle sidebar"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:inline-flex"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {ADMIN_NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                active
                  ? "bg-sky-500/20 text-cyan-300 border border-sky-500/30"
                  : "text-slate-300 hover:bg-slate-900/90 hover:text-white"
              )}
            >
              {ICON_MAP[item.key]}
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-slate-800/80 p-3 text-xs">
        {!collapsed && (
          <Link
            href="/dashboard"
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
          >
            <BarChart3 className="h-3.5 w-3.5 text-cyan-400" />
            Researcher Workbench
          </Link>
        )}
        <div className="flex items-center justify-between gap-2">
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{user.full_name}</p>
              <p className="truncate text-[10px] text-cyan-300 uppercase">{user.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            title="Sign out"
            className="rounded-md p-1.5 text-rose-400 hover:bg-slate-800 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F3F6FA] text-slate-900">
      {/* Persistent Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 transition-all duration-200 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-hidden",
          collapsed ? "w-16" : "w-64"
        )}
      >
        {sidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="h-full w-64 shrink-0">{sidebarBody}</div>
          <div className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <button
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="absolute right-4 top-4 rounded-lg bg-white p-2 text-slate-900 shadow"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Right Control Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {/* Top Enterprise Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileOpen(true)}
                className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  {title}
                </h1>
                {subtitle && (
                  <p className="line-clamp-1 text-xs text-slate-500">{subtitle}</p>
                )}
              </div>
            </div>

            {/* Global Search, Status, Notifications, Date/Time, Quick Actions, Profile */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <div className="relative hidden md:block">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <Input
                  aria-label="Global admin search"
                  className="h-8 w-52 pl-8 text-xs"
                  placeholder="Global search (users, models, datasets)..."
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                />
                {searchQ.trim().length >= 2 && searchData && (
                  <div className="absolute right-0 top-9 z-40 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                    <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                      Search Results ({searchData.results.length})
                    </p>
                    {searchData.results.length === 0 ? (
                      <p className="px-2 py-2 text-xs text-slate-500">No matches found.</p>
                    ) : (
                      searchData.results.map((r, i) => (
                        <Link
                          key={i}
                          href={r.href}
                          onClick={() => setSearchQ("")}
                          className="block rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-slate-900">{r.title}</span>
                            <Badge variant="indigo">{r.type}</Badge>
                          </div>
                          <p className="truncate text-[11px] text-slate-500">{r.subtitle}</p>
                        </Link>
                      ))
                    )}
                  </div>
                )}
              </div>

              <Badge variant="emerald" className="hidden sm:inline-flex">
                <ShieldCheck className="h-3 w-3" />
                System Operational
              </Badge>

              {nowText && (
                <span className="hidden text-[11px] font-mono text-slate-500 xl:inline">
                  {nowText}
                </span>
              )}

              {/* Notifications Popover */}
              <div className="relative">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Notifications"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setQuickOpen(false);
                  }}
                >
                  <Bell className="h-3.5 w-3.5" />
                  {(notifs?.unread_count ?? 0) > 0 && (
                    <span className="rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">
                      {notifs?.unread_count}
                    </span>
                  )}
                </Button>
                {notifOpen && (
                  <div className="absolute right-0 top-10 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">Admin Alerts</span>
                      <button className="text-[11px] text-slate-500" onClick={() => setNotifOpen(false)}>
                        Close
                      </button>
                    </div>
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {notifs?.items.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-lg border p-2 text-xs ${n.is_read ? "border-slate-100 bg-slate-50" : "border-sky-200 bg-sky-50/50"}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">{n.title}</span>
                            {!n.is_read && (
                              <button
                                onClick={() => markReadMut.mutate(n.id)}
                                className="text-[10px] font-medium text-sky-700 hover:underline"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-600">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              <div className="relative">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setQuickOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Quick Action
                </Button>
                {quickOpen && (
                  <div className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl text-xs">
                    {[
                      { label: "Start Training Job", href: "/admin/training" },
                      { label: "Import Dataset (CSV/JSON)", href: "/admin/data" },
                      { label: "Manage Models & Deploy", href: "/admin/models" },
                      { label: "Add User / Role", href: "/admin/users" },
                      { label: "Export Admin Report", href: "/admin/reports" },
                    ].map((act) => (
                      <Link
                        key={act.href}
                        href={act.href}
                        onClick={() => setQuickOpen(false)}
                        className="block rounded-lg px-3 py-2 font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {act.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {actions}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 space-y-6 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
