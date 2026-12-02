"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Save, Settings, ShieldCheck } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Textarea } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface PlatformSettingRow {
  id: number;
  category: string;
  key: string;
  value_json: Record<string, unknown>;
  description?: string | null;
  updated_at: string;
}

export default function AdminSettingsPage() {
  const qc = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const { data: settings = [], isLoading, error, refetch, isFetching } = useQuery<PlatformSettingRow[]>({
    queryKey: ["admin-center-settings"],
    queryFn: () => apiFetch<PlatformSettingRow[]>("/admin-center/settings"),
  });

  const saveMut = useMutation({
    mutationFn: ({ key, value_json }: { key: string; value_json: Record<string, unknown> }) =>
      apiFetch<{ key: string; updated_at: string }>(`/admin-center/settings/${encodeURIComponent(key)}`, {
        method: "PATCH",
        body: JSON.stringify({ value_json }),
      }),
    onSuccess: (res) => {
      setBanner({ kind: "ok", text: `Saved setting "${res.key}" cleanly and recorded audit log.` });
      qc.invalidateQueries({ queryKey: ["admin-center-settings"] });
    },
    onError: (err: Error) => setBanner({ kind: "err", text: err.message }),
  });

  const categories = ["all", ...Array.from(new Set(settings.map((s) => s.category)))];
  const visible =
    selectedCategory === "all" ? settings : settings.filter((s) => s.category === selectedCategory);

  const handleSaveSetting = (s: PlatformSettingRow) => {
    const rawText = drafts[s.key] ?? JSON.stringify(s.value_json, null, 2);
    try {
      const parsed = JSON.parse(rawText);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("Setting payload must be a JSON object.");
      }
      saveMut.mutate({ key: s.key, value_json: parsed as Record<string, unknown> });
    } catch (err) {
      setBanner({
        kind: "err",
        text: `Invalid JSON for "${s.key}": ${err instanceof Error ? err.message : "Syntax error"}`,
      });
    }
  };

  return (
    <AdminShell
      title="Platform Configuration & Governance Settings"
      subtitle="Categorized configuration tabs for general, AI/ML policy, ADMET thresholds, external sources, notifications, and security posture"
      actions={
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Reload Settings
        </Button>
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

        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>
            Secret Safeguard Active: Signing keys (`SECRET_KEY`), database passwords, and private credentials are flagged
            sensitive on the backend and are never exposed or editable through HTTP APIs.
          </span>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategory === cat
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {cat.replace(/_/g, " ").toUpperCase()}
            </button>
          ))}
        </div>

        <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={visible.length === 0}>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {visible.map((s) => {
              const currentText = drafts[s.key] ?? JSON.stringify(s.value_json, null, 2);
              return (
                <Card key={s.key}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 font-mono text-sm">
                        <Settings className="h-4 w-4 text-teal-700" />
                        {s.key}
                      </CardTitle>
                      <Badge variant="neutral">{s.category}</Badge>
                    </div>
                    <CardDescription>{s.description || "Configurable governance JSON policy"}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <Textarea
                      value={currentText}
                      onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))}
                      className="min-h-[110px] font-mono text-[11px]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        Updated: {new Date(s.updated_at).toLocaleString()}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => handleSaveSetting(s)}
                        disabled={saveMut.isPending}
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save Setting
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </StateWrapper>
      </div>
    </AdminShell>
  );
}
