"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GitBranch, RefreshCw, Search, ShieldAlert } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface PipelineTask {
  task_id: number;
  title: string;
  research_question: string;
  disease: string;
  disease_mondo_id?: string | null;
  targets: string[];
  compound_predictions_count: number;
  reports_count: number;
  current_stage: string;
  processing_status: string;
  workflow_state: Record<string, unknown>;
  model_version_used?: string | null;
  data_sources_used: string[];
  warnings: string[];
  created_at: string;
  updated_at?: string | null;
}

interface PipelineResponse {
  total: number;
  tasks: PipelineTask[];
}

export default function AdminPipelinePage() {
  const [stageFilter, setStageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery<PipelineResponse>({
    queryKey: ["admin-center-pipeline", stageFilter, statusFilter, searchQ],
    queryFn: () =>
      apiFetch<PipelineResponse>(
        `/admin-center/pipeline/tasks?stage=${encodeURIComponent(stageFilter)}&status=${encodeURIComponent(
          statusFilter
        )}&q=${encodeURIComponent(searchQ)}`
      ),
  });

  const tasks = data?.tasks ?? [];
  const selected = tasks.find((t) => t.task_id === selectedId) ?? tasks[0] ?? null;

  return (
    <AdminShell
      title="Drug Discovery Pipeline & Research Tasks"
      subtitle="End-to-end supervisory queue across 14-stage computational disease investigations, targets, DTI predictions, and reports"
      actions={
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh Queue
        </Button>
      }
    >
      <div className="space-y-6">
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 pt-5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search by project title, disease, target, or MONDO ID..."
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full sm:w-44"
              aria-label="Filter status"
            >
              <option value="">All Statuses</option>
              <option value="completed">completed</option>
              <option value="in_progress">in_progress</option>
              <option value="pending">pending</option>
            </Select>
            <Input
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              placeholder="Stage key (optional)..."
              className="w-full sm:w-48"
            />
          </CardContent>
        </Card>

        <StateWrapper
          isLoading={isLoading}
          error={error as Error | null}
          isEmpty={tasks.length === 0}
          emptyTitle="No research workflow tasks found"
          emptyDescription="Researchers can create new investigations from the Researcher Dashboard or Disease Intelligence pages."
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-teal-700" />
                  Investigation Workflows ({data?.total ?? tasks.length})
                </CardTitle>
                <CardDescription>Click a workflow task to inspect its stage matrix, model versions, and warnings</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Project / Disease</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Stage</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Status</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Counts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tasks.map((task) => (
                      <tr
                        key={task.task_id}
                        onClick={() => setSelectedId(task.task_id)}
                        className={`cursor-pointer ${
                          selected?.task_id === task.task_id ? "bg-teal-50/60" : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">
                            #{task.task_id} {task.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {task.disease} {task.disease_mondo_id ? `(${task.disease_mondo_id})` : ""}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-700">
                          {task.current_stage}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge
                            variant={
                              task.processing_status === "completed"
                                ? "emerald"
                                : task.processing_status === "in_progress"
                                ? "teal"
                                : "amber"
                            }
                          >
                            {task.processing_status}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-700">
                          {task.targets.length} tgt · {task.compound_predictions_count} pred · {task.reports_count} rpt
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Stage Detail Inspector</CardTitle>
                <CardDescription>
                  {selected ? `Workflow #${selected.task_id}: ${selected.title}` : "Select a research task"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {selected && (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="font-semibold text-slate-800">Research Question</p>
                      <p className="mt-1 text-slate-700">{selected.research_question || "Not specified"}</p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="neutral">Model: {selected.model_version_used || "Not assigned"}</Badge>
                      {selected.data_sources_used.map((ds) => (
                        <Badge key={ds} variant="teal">
                          {ds}
                        </Badge>
                      ))}
                    </div>

                    {selected.warnings.length > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                        <p className="flex items-center gap-1.5 font-semibold">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Pipeline Warnings
                        </p>
                        <ul className="mt-1 list-disc pl-4">
                          {selected.warnings.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div>
                      <p className="mb-1 font-semibold text-slate-800">Stage Completion Matrix</p>
                      <pre className="max-h-60 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-emerald-300">
                        {JSON.stringify(selected.workflow_state, null, 2)}
                      </pre>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </StateWrapper>
      </div>
    </AdminShell>
  );
}
