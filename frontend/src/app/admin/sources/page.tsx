"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe2, RefreshCw, ShieldCheck, Wifi } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface ScientificSourceItem {
  id: number;
  key: string;
  name: string;
  base_url: string;
  license_name: string;
  license_url?: string;
  historical_coverage?: string;
  rate_limit_notes?: string;
  status: string;
  last_synced_at?: string | null;
  record_count: number;
}

interface SourcesResponse {
  sources: ScientificSourceItem[];
  storage: {
    raw_data_dir: string;
    processed_data_dir: string;
    raw_files: string[];
    processed_files: string[];
  };
}

interface EvidenceItem {
  id: number;
  entity_type: string;
  entity_id: string;
  claim_text: string;
  source_name: string;
  stable_identifier: string;
  evidence_category: string;
  measurement_value?: string | null;
  measurement_units?: string | null;
}

export default function AdminSourcesPage() {
  const qc = useQueryClient();
  const [evidenceFilter, setEvidenceFilter] = useState("");
  const [probeBanner, setProbeBanner] = useState<string | null>(null);

  const sourcesQuery = useQuery<SourcesResponse>({
    queryKey: ["admin-sources-list"],
    queryFn: () => apiFetch<SourcesResponse>("/sources"),
  });

  const evidenceQuery = useQuery<EvidenceItem[]>({
    queryKey: ["admin-sources-evidence", evidenceFilter],
    queryFn: () =>
      apiFetch<EvidenceItem[]>(`/sources/evidence?category=${encodeURIComponent(evidenceFilter)}&limit=60`),
  });

  const probeMut = useMutation({
    mutationFn: (key: string) =>
      apiFetch<{ source_key?: string; reachable?: boolean; status: string; checked_at: string }>(
        `/sources/${key}/check`,
        { method: "POST" }
      ),
    onSuccess: (res, key) => {
      setProbeBanner(`Live connectivity probe for "${key}": status=${res.status} (checked ${new Date(res.checked_at).toLocaleTimeString()}).`);
      qc.invalidateQueries({ queryKey: ["admin-sources-list"] });
    },
    onError: (err: Error) => setProbeBanner(`Probe failed: ${err.message}`),
  });

  const sources = sourcesQuery.data?.sources ?? [];

  return (
    <AdminShell
      title="Research & Scientific Data Sources"
      subtitle="Manage external scientific feeds (ChEMBL, Open Targets, PubChem, UniProt, Reactome), run live reachability probes, and enforce evidence provenance rules"
      actions={
        <Button variant="outline" size="sm" onClick={() => sourcesQuery.refetch()} disabled={sourcesQuery.isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${sourcesQuery.isFetching ? "animate-spin" : ""}`} />
          Refresh Feeds
        </Button>
      }
    >
      <div className="space-y-6">
        {probeBanner && (
          <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-slate-800">
            <span>{probeBanner}</span>
            <button type="button" onClick={() => setProbeBanner(null)} className="font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Provenance Classification Rules */}
        <Card className="border-slate-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              Mandatory Evidence Provenance Separation Rules
            </CardTitle>
            <CardDescription>
              Every record exposed in researcher views and reports must explicitly carry one verified provenance tier
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-xs">
            <EvidenceBadge category="experimental" />
            <EvidenceBadge category="published_literature" />
            <EvidenceBadge category="curated_database" />
            <EvidenceBadge category="computational_prediction" />
            <EvidenceBadge category="unverified" />
          </CardContent>
        </Card>

        <StateWrapper isLoading={sourcesQuery.isLoading} error={sourcesQuery.error as Error | null} isEmpty={sources.length === 0}>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-teal-700" />
                Connected Biomedical &amp; Chemical Sources ({sources.length})
              </CardTitle>
              <CardDescription>Live endpoint availability, licensing terms, rate limits, and sync timestamps</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Source Name</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Endpoint / License</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Records</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Status</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Last Sync</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Live Probe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sources.map((src) => (
                    <tr key={src.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{src.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{src.key}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="max-w-xs truncate font-mono text-[11px] text-sky-700">{src.base_url}</p>
                        <p className="text-[11px] text-slate-500">{src.license_name}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-slate-700">
                        {src.record_count}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <Badge variant={src.status === "reachable" || src.status === "active" ? "emerald" : "amber"}>
                          {src.status}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                        {src.last_synced_at ? new Date(src.last_synced_at).toLocaleString() : "Never probed"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => probeMut.mutate(src.key)}
                          disabled={probeMut.isPending}
                        >
                          <Wifi className="h-3.5 w-3.5" />
                          Probe
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </StateWrapper>

        {/* Provenance Ledger */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle>Recorded Scientific Evidence Ledger</CardTitle>
              <CardDescription>Audited claims tagged with stable identifiers and evidence classification</CardDescription>
            </div>
            <Select
              value={evidenceFilter}
              onChange={(e) => setEvidenceFilter(e.target.value)}
              className="w-full sm:w-64"
              aria-label="Filter evidence category"
            >
              <option value="">All Evidence Categories</option>
              <option value="experimental">experimental</option>
              <option value="published_literature">published_literature</option>
              <option value="curated_database">curated_database</option>
              <option value="computational_prediction">computational_prediction</option>
              <option value="unverified">unverified</option>
            </Select>
          </CardHeader>
          <CardContent>
            {evidenceQuery.isLoading ? (
              <p className="text-xs text-slate-500">Loading evidence records...</p>
            ) : (evidenceQuery.data?.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">No evidence records match the selected provenance category.</p>
            ) : (
              <div className="space-y-2">
                {evidenceQuery.data?.slice(0, 25).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium text-slate-900">{ev.claim_text}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {ev.entity_type} #{ev.entity_id} · {ev.source_name} · {ev.stable_identifier}
                        {ev.measurement_value ? ` · ${ev.measurement_value} ${ev.measurement_units ?? ""}` : ""}
                      </p>
                    </div>
                    <EvidenceBadge category={ev.evidence_category} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
