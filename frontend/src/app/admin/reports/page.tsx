"use client";

import React, { useState } from "react";
import { Download, Eye, FileSpreadsheet, ShieldAlert } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { API_BASE, getStoredToken } from "@/lib/api";

const REPORT_CATALOG = [
  {
    key: "platform_usage",
    title: "Platform Usage & Infrastructure Summary",
    description: "Host telemetry, PostgreSQL connectivity, uptime, and request error summaries.",
  },
  {
    key: "user_activity",
    title: "User Directory & Login Activity Report",
    description: "RBAC user roster, activation flags, and last authenticated timestamps.",
  },
  {
    key: "dataset_quality",
    title: "Dataset Inventory & Validation Quality Report",
    description: "Record counts, duplicate rates, and RDKit/schema failure diagnostics across all 12 categories.",
  },
  {
    key: "model_performance",
    title: "ML Model Performance Benchmark Report",
    description: "Evaluation runs covering ROC-AUC, PR-AUC, F1, MAE, and R² metrics by split strategy.",
  },
  {
    key: "training_experiments",
    title: "Training & Experiment Audit Report",
    description: "Registered models paired with benchmark validation metrics.",
  },
  {
    key: "pipeline_performance",
    title: "Pipeline & Governance Event Summary",
    description: "Audited workflow actions and operational telemetry across platform subsystems.",
  },
  {
    key: "api_usage",
    title: "API Usage & Response Latency Report",
    description: "Recent FastAPI method, route, HTTP status, and response timing logs.",
  },
  {
    key: "system_health",
    title: "System Health Diagnostic Snapshot",
    description: "Point-in-time CPU, RAM, storage volume, DB latency, and training job health.",
  },
  {
    key: "security_events",
    title: "Security & Authentication Audit Report",
    description: "Login success/failure trail, RBAC edits, session revocations, and exports.",
  },
] as const;

export default function AdminReportsPage() {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [previewPayload, setPreviewPayload] = useState<Record<string, unknown> | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const exportReport = async (reportType: string, format: "csv" | "pdf" | "json", previewOnly = false) => {
    setDownloadingKey(`${reportType}:${format}`);
    setBanner(null);
    try {
      const token = getStoredToken();
      const resp = await fetch(`${API_BASE}/admin-center/reports/export`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ report_type: reportType, format }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `Report export failed (${resp.status})`);
      }

      if (previewOnly && format === "json") {
        const data = (await resp.json()) as Record<string, unknown>;
        setPreviewPayload(data);
        setBanner({ kind: "ok", text: `Loaded live JSON preview for "${reportType}".` });
        return;
      }

      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `veridrug_${reportType}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBanner({ kind: "ok", text: `Generated and downloaded veridrug_${reportType}.${format}.` });
    } catch (err) {
      setBanner({ kind: "err", text: err instanceof Error ? err.message : "Export error" });
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <AdminShell
      title="Administrative Reports & Analytics Exports"
      subtitle="Export verified PostgreSQL & telemetry reports in CSV, PDF, or JSON formats with timestamps and data-source provenance"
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

        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-slate-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <span>
            Every exported report embeds UTC generation timestamp, administrator identity, and backend source attribution
            without placeholder or synthetic statistics.
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {REPORT_CATALOG.map((rep) => (
            <Card key={rep.key} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-teal-700" />
                    {rep.title}
                  </CardTitle>
                </div>
                <CardDescription>{rep.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Badge variant="neutral" className="font-mono text-[11px]">
                  {rep.key}
                </Badge>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={Boolean(downloadingKey)}
                    onClick={() => exportReport(rep.key, "csv")}
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={Boolean(downloadingKey)}
                    onClick={() => exportReport(rep.key, "pdf")}
                  >
                    <Download className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={Boolean(downloadingKey)}
                    onClick={() => exportReport(rep.key, "json")}
                  >
                    <Download className="h-3.5 w-3.5" />
                    JSON
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={Boolean(downloadingKey)}
                    onClick={() => exportReport(rep.key, "json", true)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {previewPayload && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Live Report Preview ({String(previewPayload.report_type || "")})</CardTitle>
                <CardDescription>
                  Generated {String(previewPayload.generated_at || "")} · Source:{" "}
                  {String(previewPayload.data_source || "")}
                </CardDescription>
              </div>
              <Button size="sm" variant="outline" onClick={() => setPreviewPayload(null)}>
                Close Preview
              </Button>
            </CardHeader>
            <CardContent>
              <pre className="max-h-80 overflow-auto rounded-lg bg-slate-950 p-4 text-[11px] text-emerald-300">
                {JSON.stringify(previewPayload, null, 2)}
              </pre>
            </CardContent>
          </Card>
        )}
      </div>
    </AdminShell>
  );
}
