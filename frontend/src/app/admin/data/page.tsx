"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Database, FileCheck2, RefreshCw, Search, ShieldAlert, Upload } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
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
import { API_BASE, apiFetch, getStoredToken } from "@/lib/api";

interface DatasetRecord {
  id: number;
  name: string;
  category: string;
  source_key: string;
  version: string;
  data_format: string;
  record_count: number;
  duplicate_count: number;
  failed_record_count: number;
  validation_status: string;
  availability: string;
  raw_path?: string | null;
  processed_path?: string | null;
  provenance_summary?: string | null;
  quality_report: Record<string, unknown>;
  version_history: Array<Record<string, unknown>>;
  last_synced_at?: string | null;
  imported_at: string;
}

interface DatasetsResponse {
  categories: string[];
  datasets: DatasetRecord[];
}

interface DatasetDetailResponse {
  dataset: DatasetRecord;
  preview_rows: Array<Record<string, unknown>>;
}

export default function AdminDataManagementPage() {
  const qc = useQueryClient();
  const [category, setCategory] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showImport, setShowImport] = useState(false);

  // Import state
  const [impName, setImpName] = useState("");
  const [impCategory, setImpCategory] = useState("bioactivity_assays");
  const [impSource, setImpSource] = useState("chembl");
  const [impVersion, setImpVersion] = useState("1.0.0");
  const [impFile, setImpFile] = useState<File | null>(null);
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const listQuery = useQuery<DatasetsResponse>({
    queryKey: ["admin-center-datasets", category, searchQ],
    queryFn: () =>
      apiFetch<DatasetsResponse>(
        `/admin-center/datasets?category=${encodeURIComponent(category)}&q=${encodeURIComponent(searchQ)}`
      ),
  });

  const datasets = listQuery.data?.datasets ?? [];
  const categories = listQuery.data?.categories ?? [];
  const activeId = selectedId ?? datasets[0]?.id ?? null;

  const detailQuery = useQuery<DatasetDetailResponse>({
    queryKey: ["admin-center-dataset-detail", activeId],
    queryFn: () => apiFetch<DatasetDetailResponse>(`/admin-center/datasets/${activeId}`),
    enabled: Boolean(activeId),
  });

  const validateMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{ message?: string; validation_status?: string; duplicate_count?: number; failed_record_count?: number }>(
        `/admin-center/datasets/${id}/validate`,
        { method: "POST" }
      ),
    onSuccess: (res) => {
      setBanner({
        type: "ok",
        kind: "ok",
        text: `Validation finished (${res.validation_status ?? "checked"}); duplicates=${res.duplicate_count ?? 0}, failed=${res.failed_record_count ?? 0}.`,
      } as { kind: "ok"; text: string });
      qc.invalidateQueries({ queryKey: ["admin-center-datasets"] });
      qc.invalidateQueries({ queryKey: ["admin-center-dataset-detail", activeId] });
    },
    onError: (err: Error) => setBanner({ kind: "err", text: err.message }),
  });

  const importMut = useMutation({
    mutationFn: async () => {
      if (!impFile) throw new Error("Choose a CSV or JSON file to import.");
      const fd = new FormData();
      fd.append("name", impName);
      fd.append("category", impCategory);
      fd.append("source_key", impSource);
      fd.append("version", impVersion);
      fd.append("file", impFile);

      const token = getStoredToken();
      const resp = await fetch(`${API_BASE}/admin-center/datasets/import`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.detail || `Import failed (${resp.status})`);
      }
      return resp.json();
    },
    onSuccess: (res) => {
      setBanner({
        kind: "ok",
        text: `Imported "${res.name}" (${res.record_count} rows, failed=${res.failed_record_count}, duplicates=${res.duplicate_count}).`,
      });
      setShowImport(false);
      setImpName("");
      setImpFile(null);
      if (res.id) setSelectedId(res.id);
      qc.invalidateQueries({ queryKey: ["admin-center-datasets"] });
    },
    onError: (err: Error) => setBanner({ kind: "err", text: err.message }),
  });

  const detail = detailQuery.data;

  return (
    <AdminShell
      title="Data Management & Quality Center"
      subtitle="Inspect all 12 scientific dataset categories, import CSV/JSON feeds, audit SMILES/schema errors, and preview records"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => listQuery.refetch()} disabled={listQuery.isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${listQuery.isFetching ? "animate-spin" : ""}`} />
            Sync Inventory
          </Button>
          <Button size="sm" onClick={() => setShowImport((v) => !v)}>
            <Upload className="h-3.5 w-3.5" />
            Import Dataset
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

        {showImport && (
          <Card className="border-teal-200">
            <CardHeader>
              <CardTitle>Import &amp; Validate Scientific Dataset (CSV / JSON)</CardTitle>
              <CardDescription>
                Runs RDKit SMILES validation &amp; duplicate detection before registering into PostgreSQL and disk storage
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  importMut.mutate();
                }}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Dataset Name</label>
                  <Input
                    required
                    value={impName}
                    onChange={(e) => setImpName(e.target.value)}
                    placeholder="e.g., Tuberculosis InhA Bioactivity Batch"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                  <Select value={impCategory} onChange={(e) => setImpCategory(e.target.value)}>
                    {(categories.length > 0
                      ? categories
                      : [
                          "diseases",
                          "genes_proteins",
                          "biochemical_pathways",
                          "bioactivity_assays",
                          "drugs_compounds",
                          "molecular_structures",
                          "admet_toxicity",
                          "historical_tb_evidence",
                          "literature_provenance",
                          "ml_training_datasets",
                          "model_artifacts",
                          "generated_reports",
                        ]
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Source Identifier</label>
                  <Input required value={impSource} onChange={(e) => setImpSource(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Version Tag</label>
                  <Input required value={impVersion} onChange={(e) => setImpVersion(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Upload File (.csv / .json)</label>
                  <Input
                    type="file"
                    accept=".csv,.json"
                    required
                    onChange={(e) => setImpFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowImport(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={importMut.isPending}>
                    {importMut.isPending ? "Validating & Importing..." : "Import Dataset"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Filter Bar */}
        <Card>
          <CardContent className="space-y-3 pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search datasets by name, source key, or provenance..."
                  className="pl-9"
                />
              </div>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full sm:w-64"
                aria-label="Filter category"
              >
                <option value="">All 12 Data Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        <StateWrapper
          isLoading={listQuery.isLoading}
          error={listQuery.error as Error | null}
          isEmpty={datasets.length === 0}
          emptyTitle="No matching datasets found"
          emptyDescription="Adjust filters or import a dataset file above."
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Dataset Table */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-teal-700" />
                  Managed Scientific Datasets ({datasets.length})
                </CardTitle>
                <CardDescription>Click any dataset row to inspect raw/processed paths, quality report, and sample rows</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Dataset</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Category</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Records / Faults</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Status</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {datasets.map((ds) => (
                      <tr
                        key={ds.id}
                        onClick={() => setSelectedId(ds.id)}
                        className={`cursor-pointer ${
                          activeId === ds.id ? "bg-teal-50/60" : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">{ds.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {ds.source_key} · v{ds.version} · {ds.data_format}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                          {ds.category.replace(/_/g, " ")}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-700">
                          {ds.record_count} rows · {ds.duplicate_count} dup ·{" "}
                          <span className={ds.failed_record_count > 0 ? "font-bold text-rose-700" : ""}>
                            {ds.failed_record_count} err
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            <Badge
                              variant={
                                ds.validation_status === "validated"
                                  ? "emerald"
                                  : ds.validation_status === "warnings" ||
                                    ds.validation_status === "partial_warnings"
                                  ? "amber"
                                  : "rose"
                              }
                            >
                              {ds.validation_status}
                            </Badge>
                            <Badge variant={ds.availability === "available" ? "teal" : "neutral"}>
                              {ds.availability}
                            </Badge>
                          </div>
                        </td>
                        <td
                          className="whitespace-nowrap px-3 py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => validateMut.mutate(ds.id)}
                            disabled={validateMut.isPending}
                          >
                            <FileCheck2 className="h-3.5 w-3.5" />
                            Validate
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Dataset Inspector & Row Preview */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Dataset Provenance &amp; Row Preview</CardTitle>
                <CardDescription>
                  {detail ? `${detail.dataset.name} (${detail.dataset.availability})` : "Select a dataset"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {detailQuery.isLoading ? (
                  <p className="text-slate-500">Loading dataset preview rows...</p>
                ) : detail ? (
                  <>
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="font-semibold text-slate-800">Storage Paths</p>
                      <p className="font-mono text-[11px] text-slate-600">
                        Raw: {detail.dataset.raw_path || "PostgreSQL managed"}
                      </p>
                      <p className="font-mono text-[11px] text-slate-600">
                        Processed: {detail.dataset.processed_path || "N/A"}
                      </p>
                      {detail.dataset.provenance_summary && (
                        <p className="pt-1 text-slate-700">{detail.dataset.provenance_summary}</p>
                      )}
                    </div>

                    <div>
                      <p className="mb-1 font-semibold text-slate-800">Quality Report</p>
                      <pre className="max-h-32 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-emerald-300">
                        {JSON.stringify(detail.dataset.quality_report, null, 2)}
                      </pre>
                    </div>

                    <div>
                      <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-800">
                        {detail.preview_rows.length > 0 ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        Sample Rows ({detail.preview_rows.length} shown)
                      </p>
                      {detail.preview_rows.length === 0 ? (
                        <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-500">
                          No preview rows returned for this dataset category yet.
                        </p>
                      ) : (
                        <div className="max-h-60 overflow-auto rounded-lg border border-slate-200">
                          <pre className="p-3 font-mono text-[11px] text-slate-800">
                            {JSON.stringify(detail.preview_rows.slice(0, 8), null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500">Select a dataset to inspect provenance and sample records.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </StateWrapper>
      </div>
    </AdminShell>
  );
}
