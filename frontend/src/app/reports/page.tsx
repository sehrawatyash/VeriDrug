"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { apiFetch, downloadAuthenticatedFile } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface DiseaseOpt {
  id: number;
  name: string;
  mondo_id?: string;
}

interface ReportSummary {
  id: number;
  title: string;
  research_question: string;
  model_versions_used: string[];
  generated_at: string;
}

interface ReportDetail extends ReportSummary {
  report_markdown: string;
}

export default function ReportsPage() {
  const qc = useQueryClient();
  const { activeProjectId } = useAuth();
  const [diseaseId, setDiseaseId] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);

  const { data: diseases } = useQuery({
    queryKey: ["diseases", ""],
    queryFn: () => apiFetch<DiseaseOpt[]>("/diseases"),
  });
  const { data: reports, isLoading: rLoading } = useQuery({
    queryKey: ["reports"],
    queryFn: () => apiFetch<ReportSummary[]>("/reports"),
  });

  const activeDiseaseId = diseaseId ?? diseases?.[0]?.id ?? null;
  const activeReportId = selectedReportId ?? reports?.[0]?.id ?? null;

  const { data: reportDetail, isLoading: detailLoading } = useQuery({
    queryKey: ["report-detail", activeReportId],
    queryFn: () => apiFetch<ReportDetail>(`/reports/${activeReportId}`),
    enabled: activeReportId !== null,
  });

  const genMut = useMutation({
    mutationFn: () =>
      apiFetch<ReportDetail>("/reports/generate", {
        method: "POST",
        body: JSON.stringify({
          disease_id: activeDiseaseId,
          project_id: activeProjectId,
          research_question: question || undefined,
        }),
      }),
    onSuccess: (created) => {
      setSelectedReportId(created.id);
      void qc.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  return (
    <AppShell
      title="Scientific Research Report Generator"
      subtitle="Generate downloadable multi-section research dossiers separating experimental facts from computational predictions"
    >
      <Card>
        <CardHeader>
          <CardTitle>Generate New Scientific Report</CardTitle>
          <CardDescription>
            Compiles disease overview, pathophysiology, pathways, targets, experimental bioactivities, ML DTI predictions, metrics, ADMET, ranking, and limitations
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              genMut.mutate();
            }}
          >
            <Select
              value={activeDiseaseId ?? ""}
              onChange={(e) => setDiseaseId(Number(e.target.value))}
            >
              {diseases?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.mondo_id || d.id})
                </option>
              ))}
            </Select>
            <Input
              className="md:col-span-2"
              placeholder="Optional custom research question..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Button type="submit" disabled={genMut.isPending || !activeDiseaseId}>
              <FileText className="h-4 w-4" />
              {genMut.isPending ? "Generating..." : "Generate Report"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Saved Research Reports ({reports?.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <StateWrapper isLoading={rLoading} isEmpty={!reports || reports.length === 0} emptyTitle="No reports generated yet">
              {reports?.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedReportId(r.id)}
                  className={`w-full rounded-lg border p-3 text-left text-xs ${
                    activeReportId === r.id ? "border-teal-500 bg-teal-50/50" : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <p className="font-semibold text-slate-900">{r.title}</p>
                  <p className="mt-1 line-clamp-2 text-slate-500">{r.research_question}</p>
                </button>
              ))}
            </StateWrapper>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{reportDetail?.title || "Report Preview"}</CardTitle>
                <CardDescription>
                  {reportDetail ? `Generated ${reportDetail.generated_at}` : "Select or generate a report"}
                </CardDescription>
              </div>
              {reportDetail && (
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["markdown", "md"],
                      ["html", "html"],
                      ["json", "json"],
                      ["pdf", "pdf"],
                    ] as const
                  ).map(([fmt, ext]) => (
                    <Button
                      key={fmt}
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void downloadAuthenticatedFile(
                          `/reports/${reportDetail.id}/export?format=${fmt}`,
                          `veridrug_report_${reportDetail.id}.${ext}`
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      {fmt.toUpperCase()}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <StateWrapper isLoading={detailLoading} isEmpty={!reportDetail}>
              {reportDetail && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {reportDetail.model_versions_used.map((m) => (
                      <Badge key={m} variant="indigo">{m}</Badge>
                    ))}
                  </div>
                  <pre className="max-h-[540px] overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
                    {reportDetail.report_markdown}
                  </pre>
                </div>
              )}
            </StateWrapper>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
