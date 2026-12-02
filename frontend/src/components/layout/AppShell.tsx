"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  FlaskConical,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { NAV_GROUPS } from "./navigation";
import { cn, Badge, Select } from "@/components/ui/primitives";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import type { ResearchProject } from "@/lib/types";

export function AppShell({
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, loading, activeProjectId, setActiveProjectId, logout } = useAuth();

  useEffect(() => {
    if (!loading && !user) {
      const target = pathname && pathname !== "/login" ? `/login?next=${encodeURIComponent(pathname)}` : "/login";
      router.replace(target);
    }
  }, [loading, user, pathname, router]);

  const { data: projects } = useQuery({
    queryKey: ["projects"],
    queryFn: () => apiFetch<ResearchProject[]>("/projects"),
    enabled: Boolean(user),
    retry: false,
  });

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-teal-400" />
          <span>{loading ? "Verifying researcher session..." : "Redirecting to sign in..."}</span>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    router.replace("/login");
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-slate-800 px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white shadow">
          <FlaskConical className="h-5 w-5" />
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold tracking-tight text-white">VeriDrug</span>
            <span className="rounded bg-teal-900/70 px-1.5 py-0.5 text-[10px] font-medium text-teal-300">
              AI
            </span>
          </div>
          <p className="text-[11px] text-slate-400">Molecule Intelligence</p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((grp) => (
          <div key={grp.title}>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {grp.title}
            </p>
            <div className="space-y-0.5">
              {grp.items.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href === "/dashboard" && pathname === "/");
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-teal-600/20 text-teal-300"
                        : "text-slate-300 hover:bg-slate-900 hover:text-white"
                    )}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.badge && (
                      <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-800 p-3 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="truncate font-medium text-white">{user.full_name}</span>
            <Badge variant="teal" className="border-teal-800 bg-teal-950 text-teal-300">
              {user.role}
            </Badge>
          </div>
          <p className="truncate text-[11px] text-slate-400">{user.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-400 hover:text-rose-300"
          >
            <LogOut className="h-3 w-3" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sticky Sidebar: remains fixed at top-0 while right panel scrolls */}
      <aside className="hidden w-64 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="h-full w-64 shrink-0">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
          <button
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="absolute right-4 top-4 rounded-lg bg-white p-2 text-slate-900 shadow"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Right Information Panel */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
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
                <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900">
                  {title}
                </h1>
                {subtitle && (
                  <p className="line-clamp-1 text-xs text-slate-500">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {projects && projects.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                  <Select
                    aria-label="Active research project"
                    className="h-8 w-44 text-xs xl:w-52"
                    value={activeProjectId ?? ""}
                    onChange={(e) =>
                      setActiveProjectId(
                        e.target.value ? Number(e.target.value) : null
                      )
                    }
                  >
                    <option value="">All / No Active Project</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        #{p.id} — {p.title}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <Link
                href="/historical-tb"
                className="hidden items-center gap-1 whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-800 xl:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                TB Cutoff: 1999-12-31
              </Link>
              {(user.role === "admin" || user.role === "super_admin") && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-900 hover:bg-cyan-100"
                >
                  Admin Control Center
                </Link>
              )}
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
