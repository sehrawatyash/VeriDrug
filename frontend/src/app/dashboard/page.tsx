"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Cpu,
  Database,
  Dna,
  FileText,
  FlaskConical,
  GitBranch,
  History,
  Plus,
  Search,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { AppShell } from "@/components/layout/AppShell";
import { DisclaimerBanner } from "@/components/science/DisclaimerBanner";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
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
  ProgressBar,
  Textarea,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DashboardSummary, ResearchProject } from "@/lib/types";

const WORKFLOW_LABELS: Array<{ key: string; label: string; href: string }> = [
  { key: "disease_intelligence", label: "Disease", href: "/diseases" },
  { key: "pathophysiology", label: "Pathophysiology", href: "/pathophysiology" },
  { key: "biochemistry_pathways", label: "Pathways", href: "/pathways" },
  { key: "target_discovery", label: "Targets", href: "/targets" },
  { key: "target_validation", label: "Validation", href: "/target-validation" },
  { key: "pharmacology", label: "Pharmacology", href: "/pharmacology" },
  { key: "medicinal_chemistry", label: "MedChem", href: "/medicinal-chemistry" },
  { key: "virtual_screening", label: "Screening", href: "/virtual-screening" },
  { key: "drug_target_prediction", label: "DTI Model", href: "/dti-prediction" },
  { key: "molecular_optimisation", label: "Optimisation", href: "/optimisation" },
  { key: "admet_toxicity", label: "ADMET", href: "/admet" },
  { key: "candidate_ranking", label: "Ranking", href: "/ranking" },
  { key: "research_report", label: "Report", href: "/reports" },
];

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const { setActiveProjectId } = useAuth();
  const [showNewProject, setShowNewProject] = useState(false);
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: () => apiFetch<DashboardSummary>("/dashboard/summary"),
  });

  const createProject = useMutation({
    mutationFn: () =>
      apiFetch<ResearchProject>("/projects", {
        method: "POST",
        body: JSON.stringify({
          title,
          research_question: question,
          description,
        }),
      }),
    onSuccess: (created) => {
      setActiveProjectId(created.id);
      setTitle("");
      setQuestion("");
      setDescription("");
      setShowNewProject(false);
      void queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });

  const counts = data?.counts || {};
  const CATEGORY_SHORT: Record<string, string> = {
    experimental_evidence: "Experimental",
    literature_supported: "Literature",
    computational_prediction: "Prediction",
    ai_hypothesis: "Hypothesis",
    insufficient_evidence: "Insufficient",
  };
  const evidenceData = Object.entries(data?.evidence_breakdown || {}).map(
    ([category, total]) => ({
      category: CATEGORY_SHORT[category] || category.replace(/_/g, " "),
      fullCategory: category.replace(/_/g, " "),
      total,
    })
  );

  const activeProject = data?.recent_projects?.[0];
  const completedStages = activeProject
    ? Object.values(activeProject.workflow_state || {}).filter((s) => s === "done").length
    : 0;
  const workflowPct = Math.round((completedStages / WORKFLOW_LABELS.length) * 100);

  return (
    <AppShell
      title="Pharmaceutical Research Command Dashboard"
      subtitle="Integrated disease intelligence, target pharmacology, RDKit/XGBoost DTI prediction, and evidence provenance"
      actions={
        <Button size="sm" onClick={() => setShowNewProject((v) => !v)}>
          <Plus className="h-4 w-4" />
          New Research Project
        </Button>
      }
    >
      <DisclaimerBanner />

      {showNewProject && (
        <Card className="border-teal-200 bg-teal-50/30">
          <CardHeader>
            <CardTitle>Create Research Investigation</CardTitle>
            <CardDescription>
              Initialize a traceable end-to-end discovery workflow stored in PostgreSQL
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                createProject.mutate();
              }}
            >
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Project Title
                  </label>
                  <Input
                    required
                    placeholder="e.g., M. tuberculosis InhA Inhibitor Repurposing"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Primary Research Question
                  </label>
                  <Input
                    required
                    placeholder="e.g., Which scaffold-diverse compounds inhibit InhA with acceptable ADMET?"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Scope & Notes (Optional)
                </label>
                <Textarea
                  placeholder="Describe target organism, inclusion criteria, or dataset provenance constraints..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              {createProject.isError && (
                <p className="text-xs text-rose-700">
                  {(createProject.error as Error).message}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowNewProject(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createProject.isPending}>
                  {createProject.isPending ? "Creating..." : "Create Investigation"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <StateWrapper isLoading={isLoading} error={error as Error | null}>
        {/* Top Metrics Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="flex items-center justify-between pt-5">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Diseases & Pathways
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {counts.diseases ?? 0}{" "}
                  <span className="text-sm font-normal text-slate-500">
                    / {counts.pathways ?? 0} pw
                  </span>
                </p>
              </div>
              <div className="rounded-lg bg-teal-50 p-2.5 text-teal-700">
                <Dna className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between pt-5">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Targets & Proteins
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {counts.targets ?? 0}{" "}
                  <span className="text-sm font-normal text-slate-500">
                    / {counts.proteins ?? 0} prot
                  </span>
                </p>
              </div>
              <div className="rounded-lg bg-indigo-50 p-2.5 text-indigo-700">
                <Activity className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between pt-5">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Compounds & Bioactivities
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {counts.compounds ?? 0}{" "}
                  <span className="text-sm font-normal text-slate-500">
                    / {counts.bioactivity_measurements ?? 0} acts
                  </span>
                </p>
              </div>
              <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-700">
                <FlaskConical className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between pt-5">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Graph Edges & DTI Predictions
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {counts.knowledge_edges ?? 0}{" "}
                  <span className="text-sm font-normal text-slate-500">
                    / {counts.predictions ?? 0} pred
                  </span>
                </p>
              </div>
              <div className="rounded-lg bg-amber-50 p-2.5 text-amber-700">
                <GitBranch className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Workflow Progress & Quick Actions */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>End-to-End Discovery Pipeline</CardTitle>
                  <CardDescription>
                    {activeProject
                      ? `Latest project: ${activeProject.title} (${workflowPct}% completed)`
                      : "Create a project or launch any discovery stage directly"}
                  </CardDescription>
                </div>
                <Badge variant="teal">{WORKFLOW_LABELS.length} Stages</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <ProgressBar value={activeProject ? Math.max(8, workflowPct) : 0} />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {WORKFLOW_LABELS.map((stage, idx) => {
                  const state = activeProject?.workflow_state?.[stage.key];
                  return (
                    <Link
                      key={stage.key}
                      href={stage.href}
                      className="group min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 transition hover:border-teal-400 hover:bg-teal-50/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-medium text-slate-500">
                        <span className="shrink-0">Stage {idx + 1}</span>
                        <span
                          className={`truncate ${
                            state === "done"
                              ? "text-emerald-700"
                              : state === "in_progress"
                              ? "text-teal-700"
                              : "text-slate-400"
                          }`}
                        >
                          {state ? state.replace(/_/g, " ") : "ready"}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-semibold text-slate-800 group-hover:text-teal-900">
                        {stage.label}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick Scientific Actions</CardTitle>
              <CardDescription>Jump directly to core modules</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {[
                {
                  href: "/diseases",
                  label: "Search Disease & Pathways",
                  icon: <Search className="h-4 w-4 text-teal-700" />,
                },
                {
                  href: "/unfamiliar-disease",
                  label: "Investigate Unfamiliar Disease",
                  icon: <Database className="h-4 w-4 text-indigo-700" />,
                },
                {
                  href: "/dti-prediction",
                  label: "Run XGBoost DTI Prediction",
                  icon: <Cpu className="h-4 w-4 text-amber-700" />,
                },
                {
                  href: "/historical-tb",
                  label: "Historical TB Eval (≤1999-12-31)",
                  icon: <History className="h-4 w-4 text-rose-700" />,
                },
                {
                  href: "/reports",
                  label: "Generate Scientific Report",
                  icon: <FileText className="h-4 w-4 text-emerald-700" />,
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-700 transition hover:border-teal-300 hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2">
                    {item.icon}
                    {item.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Model Summary & Evidence Quality */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>ML Model Benchmark Summary</CardTitle>
                  <CardDescription>
                    Real persisted evaluation metrics (scaffold & external splits)
                  </CardDescription>
                </div>
                <Link
                  href="/ml-evaluation"
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  Full evaluation →
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {data?.model_summaries && data.model_summaries.length > 0 ? (
                <div className="space-y-3">
                  {data.model_summaries.map((m) => (
                    <div
                      key={`${m.model_id}-${m.split_strategy}`}
                      className="rounded-lg border border-slate-200 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {m.name}{" "}
                            <span className="font-mono text-[11px] text-slate-500">
                              v{m.version}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Split: {m.split_strategy} · n={m.dataset_size}
                          </p>
                        </div>
                        <Badge variant="indigo">{m.task_type}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-700">
                        {typeof m.metrics?.roc_auc === "number" && (
                          <span>
                            ROC-AUC:{" "}
                            <strong>{(m.metrics.roc_auc as number).toFixed(3)}</strong>
                          </span>
                        )}
                        {typeof m.metrics?.pr_auc === "number" && (
                          <span>
                            PR-AUC:{" "}
                            <strong>{(m.metrics.pr_auc as number).toFixed(3)}</strong>
                          </span>
                        )}
                        {typeof m.metrics?.f1 === "number" && (
                          <span>
                            F1: <strong>{(m.metrics.f1 as number).toFixed(3)}</strong>
                          </span>
                        )}
                        {typeof m.metrics?.r2 === "number" && (
                          <span>
                            R²: <strong>{(m.metrics.r2 as number).toFixed(3)}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No evaluation runs recorded yet. Models will appear here after training and evaluation on ChEMBL bioactivity records in Phase 5.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Evidence Provenance Distribution</CardTitle>
              <CardDescription>
                Strict separation between experimental evidence and computational predictions
              </CardDescription>
            </CardHeader>
            <CardContent>
              {evidenceData.length > 0 ? (
                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={evidenceData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="category" interval={0} tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="total" fill="#0f766e" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  No provenance records seeded yet. Seed scientific datasets from Sources or Disease Intelligence.
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Recent Projects & Predictions */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Recent Research Investigations</CardTitle>
              <CardDescription>Click a project to inspect or resume</CardDescription>
            </CardHeader>
            <CardContent>
              {data?.recent_projects && data.recent_projects.length > 0 ? (
                <div className="space-y-2.5">
                  {data.recent_projects.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {p.title}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          Stage: {p.current_stage.replace(/_/g, " ")} · Status: {p.status}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0"
                        onClick={() => setActiveProjectId(p.id)}
                      >
                        Activate
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No research projects created yet. Click &ldquo;New Research Project&rdquo; above to begin.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent DTI Predictions</CardTitle>
              <CardDescription>
                Always labeled as computational predictions, never experimental facts
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data?.recent_predictions && data.recent_predictions.length > 0 ? (
                <div className="space-y-2.5">
                  {data.recent_predictions.map((pred) => (
                    <div
                      key={pred.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {pred.target_name}
                        </p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {pred.smiles}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <EvidenceBadge category="computational_prediction" />
                        <p className="mt-1 text-xs font-semibold text-slate-800">
                          Score: {(pred.calibrated_probability ?? pred.raw_score).toFixed(3)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No predictions generated yet. Visit Drug–Target Prediction to score a compound.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </StateWrapper>
    </AppShell>
  );
}
