"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Play, RefreshCw, RotateCcw, Square, Terminal } from "lucide-react";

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

interface ExperimentItem {
  id: number;
  model_version_id?: number | null;
  name: string;
  algorithm: string;
  dataset_version: string;
  record_count: number;
  feature_config: Record<string, unknown>;
  split_config: Record<string, unknown>;
  hyperparameters: Record<string, unknown>;
  random_seed: number;
  status: string;
  started_at?: string | null;
  ended_at?: string | null;
  duration_seconds?: number | null;
  metrics: Record<string, unknown>;
  artifact_path?: string | null;
  logs_text?: string | null;
  error_message?: string | null;
  created_at: string;
}

interface ExperimentsResponse {
  available_datasets: Array<{ version: string; name: string; record_count: number; path: string }>;
  experiments: ExperimentItem[];
}

export default function AdminTrainingPage() {
  const qc = useQueryClient();
  const [name, setName] = useState("XGBoost DTI Scaffold Re-Train");
  const [algorithm, setAlgorithm] = useState("xgboost_dti");
  const [datasetVersion, setDatasetVersion] = useState("chembl-dti-v1.0.0");
  const [randomSeed, setRandomSeed] = useState(42);
  const [nEstimators, setNEstimators] = useState(280);
  const [maxDepth, setMaxDepth] = useState(6);
  const [learningRate, setLearningRate] = useState(0.06);
  const [splitStrategy, setSplitStrategy] = useState("bemis_murcko_scaffold");
  const [selectedExpId, setSelectedExpId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery<ExperimentsResponse>({
    queryKey: ["admin-center-experiments"],
    queryFn: () => apiFetch<ExperimentsResponse>("/admin-center/experiments"),
    refetchInterval: (query) => {
      const exps = query.state.data?.experiments ?? [];
      return exps.some((e) => e.status === "running" || e.status === "queued") ? 4000 : false;
    },
  });

  const startMut = useMutation({
    mutationFn: () =>
      apiFetch<{ id: number; status: string; message: string }>("/admin-center/experiments/start", {
        method: "POST",
        body: JSON.stringify({
          name,
          algorithm,
          dataset_version: datasetVersion,
          random_seed: Number(randomSeed),
          n_estimators: Number(nEstimators),
          max_depth: Number(maxDepth),
          learning_rate: Number(learningRate),
          split_strategy: splitStrategy,
        }),
      }),
    onSuccess: (res) => {
      setNotice({ kind: "ok", text: res.message });
      setSelectedExpId(res.id);
      qc.invalidateQueries({ queryKey: ["admin-center-experiments"] });
      qc.invalidateQueries({ queryKey: ["admin-center-overview"] });
    },
    onError: (err: Error) => setNotice({ kind: "err", text: err.message }),
  });

  const jobControlMut = useMutation({
    mutationFn: ({ id, op }: { id: number; op: "stop" | "restart" }) =>
      apiFetch<{ message: string }>(`/admin-center/experiments/${id}/${op}`, { method: "POST" }),
    onSuccess: (res) => {
      setNotice({ kind: "ok", text: res.message });
      qc.invalidateQueries({ queryKey: ["admin-center-experiments"] });
    },
    onError: (err: Error) => setNotice({ kind: "err", text: err.message }),
  });

  const handleExportExperiment = async (expId: number) => {
    try {
      const token = getStoredToken();
      const resp = await fetch(`${API_BASE}/admin-center/experiments/${expId}/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error(`Export failed (${resp.status})`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `veridrug_experiment_${expId}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNotice({ kind: "err", text: err instanceof Error ? err.message : "Export error" });
    }
  };

  const experiments = data?.experiments ?? [];
  const selectedExp =
    experiments.find((e) => e.id === selectedExpId) ?? (experiments.length > 0 ? experiments[0] : null);

  return (
    <AdminShell
      title="Training & Experiment Orchestration"
      subtitle="Launch real scikit-learn / XGBoost / PyTorch DTI training jobs, track hyperparameters, inspect logs, and export runs"
      actions={
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Poll Jobs
        </Button>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
              notice.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Start New Training Experiment */}
        <Card>
          <CardHeader>
            <CardTitle>Launch Reproducible Training Experiment</CardTitle>
            <CardDescription>
              Executes backend ChEMBL DTI scaffold-split training in an isolated threadpool worker and records real metrics
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                startMut.mutate();
              }}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Experiment Name</label>
                <Input required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Model Algorithm</label>
                <Select value={algorithm} onChange={(e) => setAlgorithm(e.target.value)}>
                  <option value="xgboost_dti">xgboost_dti (Primary Calibrated)</option>
                  <option value="rf_baseline">rf_baseline (Random Forest)</option>
                  <option value="deep_dti">deep_dti (PyTorch MLP)</option>
                  <option value="full_benchmark">full_benchmark (All Models)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Dataset Snapshot</label>
                <Select value={datasetVersion} onChange={(e) => setDatasetVersion(e.target.value)}>
                  {(data?.available_datasets ?? []).map((ds) => (
                    <option key={ds.version} value={ds.version}>
                      {ds.name} ({ds.record_count} rows)
                    </option>
                  ))}
                  {(!data?.available_datasets || data.available_datasets.length === 0) && (
                    <option value="chembl-dti-v1.0.0">chembl-dti-v1.0.0</option>
                  )}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Split Strategy</label>
                <Select value={splitStrategy} onChange={(e) => setSplitStrategy(e.target.value)}>
                  <option value="bemis_murcko_scaffold">Bemis-Murcko Scaffold Disjoint</option>
                  <option value="scaffold_plus_external">Scaffold + External Holdout</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">n_estimators</label>
                <Input
                  type="number"
                  min={20}
                  max={1000}
                  value={nEstimators}
                  onChange={(e) => setNEstimators(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">max_depth</label>
                <Input
                  type="number"
                  min={2}
                  max={16}
                  value={maxDepth}
                  onChange={(e) => setMaxDepth(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">learning_rate &amp; seed</label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    step="0.01"
                    min={0.005}
                    max={0.5}
                    value={learningRate}
                    onChange={(e) => setLearningRate(Number(e.target.value))}
                    aria-label="learning rate"
                  />
                  <Input
                    type="number"
                    min={0}
                    max={99999}
                    value={randomSeed}
                    onChange={(e) => setRandomSeed(Number(e.target.value))}
                    aria-label="random seed"
                  />
                </div>
              </div>
              <div className="flex items-end justify-end sm:col-span-2 lg:col-span-4">
                <Button type="submit" disabled={startMut.isPending}>
                  <Play className="h-3.5 w-3.5" />
                  {startMut.isPending ? "Submitting Job..." : "Start Training Job"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={experiments.length === 0}>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Experiments Table */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Experiment Execution Ledger</CardTitle>
                <CardDescription>Click a run to inspect hyperparameters, real training logs, and output metrics</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Run</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Status</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Dataset / Seed</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Duration</th>
                      <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {experiments.map((exp) => (
                      <tr
                        key={exp.id}
                        onClick={() => setSelectedExpId(exp.id)}
                        className={`cursor-pointer ${
                          selectedExp?.id === exp.id ? "bg-teal-50/60" : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-slate-900">
                            #{exp.id} {exp.name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">{exp.algorithm}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <Badge
                            variant={
                              exp.status === "completed"
                                ? "emerald"
                                : exp.status === "running" || exp.status === "queued"
                                ? "teal"
                                : exp.status === "failed"
                                ? "rose"
                                : "amber"
                            }
                          >
                            {exp.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          <p className="font-mono">{exp.dataset_version}</p>
                          <p>n={exp.record_count} · seed={exp.random_seed}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-700">
                          {exp.duration_seconds !== null && exp.duration_seconds !== undefined
                            ? `${exp.duration_seconds.toFixed(2)}s`
                            : "–"}
                        </td>
                        <td
                          className="whitespace-nowrap px-3 py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap gap-1">
                            {(exp.status === "running" || exp.status === "queued") && (
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => jobControlMut.mutate({ id: exp.id, op: "stop" })}
                              >
                                <Square className="h-3 w-3" />
                                Stop
                              </Button>
                            )}
                            {exp.status !== "running" && exp.status !== "queued" && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => jobControlMut.mutate({ id: exp.id, op: "restart" })}
                              >
                                <RotateCcw className="h-3 w-3" />
                                Restart
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" onClick={() => handleExportExperiment(exp.id)}>
                              <Download className="h-3 w-3" />
                              JSON
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {/* Run Inspector & Logs */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-teal-700" />
                  Run Inspector {selectedExp ? `(#${selectedExp.id})` : ""}
                </CardTitle>
                <CardDescription>Execution stdout, error traces, split configuration, and metrics</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {selectedExp ? (
                  <>
                    {selectedExp.error_message && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-900">
                        <p className="font-semibold">Error Output:</p>
                        <p className="mt-1 font-mono text-[11px]">{selectedExp.error_message}</p>
                      </div>
                    )}
                    <div>
                      <p className="mb-1 font-semibold text-slate-800">Metrics Output</p>
                      <pre className="max-h-36 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-emerald-300">
                        {JSON.stringify(selectedExp.metrics, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 font-semibold text-slate-800">Training Logs</p>
                      <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-200 whitespace-pre-wrap">
                        {selectedExp.logs_text || "No training log lines captured for this run."}
                      </pre>
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500">Select an experiment run from the table.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </StateWrapper>
      </div>
    </AdminShell>
  );
}
