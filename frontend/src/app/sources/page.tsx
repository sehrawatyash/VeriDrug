"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface SourcesResp {
  sources: Array<{
    id: number;
    key: string;
    name: string;
    base_url: string;
    license_name: string;
    historical_coverage: string;
    rate_limit_notes: string;
    status: string;
    last_synced_at?: string | null;
  }>;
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
  retrieval_date: string;
  evidence_category: string;
  data_quality_flag: string;
}

export default function SourcesPage() {
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["sources"],
    queryFn: () => apiFetch<SourcesResp>("/sources"),
  });

  const { data: evidence } = useQuery({
    queryKey: ["evidence-ledger"],
    queryFn: () => apiFetch<EvidenceItem[]>("/sources/evidence?limit=40"),
  });

  const checkMut = useMutation({
    mutationFn: (key: string) => apiFetch(`/sources/${key}/check`, { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["sources"] }),
  });

  return (
    <AppShell
      title="Datasets, Scientific Sources & Provenance"
      subtitle="Permitted biomedical repositories, licenses, raw vs. processed data separation, and evidence ledger"
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              {data.sources.map((s) => (
                <Card key={s.key}>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <CardTitle>{s.name}</CardTitle>
                        <CardDescription className="break-all">{s.base_url}</CardDescription>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant={s.status === "reachable" ? "emerald" : s.status === "degraded" ? "amber" : "neutral"}>
                          {s.status}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => checkMut.mutate(s.key)}
                          disabled={checkMut.isPending}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Probe
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-1 text-xs text-slate-600">
                    <p><strong>License:</strong> {s.license_name}</p>
                    <p><strong>Historical Coverage:</strong> {s.historical_coverage}</p>
                    <p><strong>API Policy:</strong> {s.rate_limit_notes}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Raw vs. Processed Dataset Storage Separation</CardTitle>
                <CardDescription>Immutable fetched snapshots are kept separate from cleaned ML/workflow records</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2 text-xs">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="font-semibold text-slate-900">Raw Storage ({data.storage.raw_data_dir})</p>
                  <ul className="mt-2 space-y-1 font-mono text-[11px] text-slate-600">
                    {data.storage.raw_files.length > 0 ? data.storage.raw_files.map((f) => <li key={f}>{f}</li>) : <li>No raw snapshots saved yet</li>}
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="font-semibold text-slate-900">Processed Storage ({data.storage.processed_data_dir})</p>
                  <ul className="mt-2 space-y-1 font-mono text-[11px] text-slate-600">
                    {data.storage.processed_files.length > 0 ? data.storage.processed_files.map((f) => <li key={f}>{f}</li>) : <li>Populated during ChEMBL ML dataset cleaning</li>}
                  </ul>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Scientific Evidence Provenance Ledger ({evidence?.length ?? 0})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {evidence?.map((e) => (
                  <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
                    <div className="max-w-2xl">
                      <p className="font-medium text-slate-900">{e.claim_text}</p>
                      <p className="text-[11px] text-slate-500">
                        Source: {e.source_name} · ID: {e.stable_identifier} · Quality: {e.data_quality_flag}
                      </p>
                    </div>
                    <EvidenceBadge category={e.evidence_category} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
