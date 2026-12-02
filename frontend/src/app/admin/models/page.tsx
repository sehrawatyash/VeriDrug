"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Play, Plus, RefreshCw, Server, ShieldAlert, Upload, XCircle } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { ConfirmationDialog } from "@/components/admin/ConfirmationDialog";
import {
  AdminModelRecord,
  ModelPerformanceChart,
  ModelRegistryTable,
  extractMetricSummary,
} from "@/components/admin/ModelCharts";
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
  Textarea,
} from "@/components/ui/primitives";
import { API_BASE, apiFetch, getStoredToken } from "@/lib/api";

type LifecycleAction = "validate" | "approve_override" | "deploy" | "rollback" | "deactivate";

export default function AdminModelsPage() {
  const qc = useQueryClient();
  const [selectedModel, setSelectedModel] = useState<AdminModelRecord | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    model: AdminModelRecord;
    action: LifecycleAction;
  } | null>(null);
  const [actionReason, setActionReason] = useState("Administrator governance review");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [validationResult, setValidationResult] = useState<{
    id: number;
    passed: boolean;
    summary: string;
    checks: Array<{ id: string; name: string; passed: boolean; metric: string; threshold: string; detail: string }>;
  } | null>(null);

  // Register new model form state
  const [showRegister, setShowRegister] = useState(false);
  const [regName, setRegName] = useState("");
  const [regType, setRegType] = useState("xgboost_dti");
  const [regVersion, setRegVersion] = useState("1.1.0");
  const [regAlgo, setRegAlgo] = useState("XGBClassifier");
  const [regTask, setRegTask] = useState("classification");
  const [regLimits, setRegLimits] = useState(
    "Research-support prediction only; requires wet-lab experimental validation."
  );
  const [regFile, setRegFile] = useState<File | null>(null);

  const { data: models = [], isLoading, error, refetch, isFetching } = useQuery<AdminModelRecord[]>({
    queryKey: ["admin-center-models"],
    queryFn: () => apiFetch<AdminModelRecord[]>("/admin-center/models"),
  });

  const activeSelection =
    models.find((m) => m.id === selectedModel?.id) ?? models.find((m) => m.is_active) ?? models[0] ?? null;

  const lifecycleMut = useMutation({
    mutationFn: ({ id, action, reason }: { id: number; action: LifecycleAction; reason: string }) =>
      apiFetch<{ message: string }>(`/admin-center/models/${id}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({ action, reason }),
      }),
    onSuccess: (res) => {
      setFeedback({ type: "ok", text: res.message || "Model lifecycle updated." });
      setPendingAction(null);
      qc.invalidateQueries({ queryKey: ["admin-center-models"] });
      qc.invalidateQueries({ queryKey: ["admin-center-overview"] });
    },
    onError: (err: Error) => {
      setFeedback({ type: "err", text: err.message });
      setPendingAction(null);
    },
  });

  const validateSuiteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{
        id: number;
        validation_status: string;
        passed: boolean;
        summary: string;
        checks: Array<{ id: string; name: string; passed: boolean; metric: string; threshold: string; detail: string }>;
      }>(`/admin-center/models/${id}/validate-run`, { method: "POST" }),
    onSuccess: (res) => {
      setValidationResult(res);
      setFeedback({
        type: res.passed ? "ok" : "err",
        text: `${res.summary} (status=${res.validation_status})`,
      });
      qc.invalidateQueries({ queryKey: ["admin-center-models"] });
      qc.invalidateQueries({ queryKey: ["admin-center-overview"] });
    },
    onError: (err: Error) => setFeedback({ type: "err", text: err.message }),
  });

  const registerMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append("name", regName);
      fd.append("model_type", regType);
      fd.append("version", regVersion);
      fd.append("algorithm", regAlgo);
      fd.append("task_type", regTask);
      fd.append("limitations", regLimits);
      if (regFile) fd.append("artifact", regFile);

      const token = getStoredToken();
      const resp = await fetch(`${API_BASE}/admin-center/models/register`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.detail || `Registration failed (${resp.status})`);
      }
      return resp.json();
    },
    onSuccess: (res) => {
      setFeedback({ type: "ok", text: `Registered ${res.name} (v${res.version}) as ${res.validation_status}.` });
      setShowRegister(false);
      setRegName("");
      setRegFile(null);
      qc.invalidateQueries({ queryKey: ["admin-center-models"] });
    },
    onError: (err: Error) => setFeedback({ type: "err", text: err.message }),
  });

  return (
    <AdminShell
      title="Model Registry & Governance"
      subtitle="Full ML artifact lifecycle, validation gates, deployment/rollback controls, and applicability boundaries"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setShowRegister((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            Register Model Artifact
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {feedback && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
              feedback.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {showRegister && (
          <Card className="border-teal-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-teal-700" />
                Register External or Newly Trained Model Artifact
              </CardTitle>
              <CardDescription>
                Newly registered models default to &quot;unverified&quot; and cannot be deployed until validated
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  registerMut.mutate();
                }}
                className="grid grid-cols-1 gap-4 md:grid-cols-2"
              >
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Model Display Name</label>
                  <Input
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g., XGBoost Calibrated Kinase Classifier"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Model Type Key</label>
                  <Input required value={regType} onChange={(e) => setRegType(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Semantic Version</label>
                  <Input required value={regVersion} onChange={(e) => setRegVersion(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Algorithm</label>
                  <Input required value={regAlgo} onChange={(e) => setRegAlgo(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Task Type</label>
                  <Select value={regTask} onChange={(e) => setRegTask(e.target.value)}>
                    <option value="classification">classification</option>
                    <option value="regression">regression</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Optional Weight Artifact (.joblib / .pt / .json)
                  </label>
                  <Input type="file" onChange={(e) => setRegFile(e.target.files?.[0] ?? null)} />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Known Limitations &amp; Domain Boundaries
                  </label>
                  <Textarea value={regLimits} onChange={(e) => setRegLimits(e.target.value)} />
                </div>
                <div className="flex justify-end gap-2 md:col-span-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowRegister(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={registerMut.isPending}>
                    {registerMut.isPending ? "Registering..." : "Submit Registration"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={models.length === 0}>
          <div className="space-y-6">
            <ModelPerformanceChart models={models} />

            <Card>
              <CardHeader>
                <CardTitle>Registered Models Directory</CardTitle>
                <CardDescription>
                  Deployment requires status &quot;validated&quot; or explicit authorized override; rollback logs an audit entry
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ModelRegistryTable
                  models={models}
                  selectedId={activeSelection?.id ?? null}
                  onSelect={setSelectedModel}
                  onLifecycleClick={(model, action) => setPendingAction({ model, action })}
                />
              </CardContent>
            </Card>

            {activeSelection && (
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Server className="h-4 w-4 text-teal-700" />
                      Model Card &amp; Artifact Metadata: {activeSelection.name} (v{activeSelection.version})
                    </CardTitle>
                    <CardDescription>{activeSelection.training_dataset_desc}</CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(activeSelection.validation_status === "unvalidated" ||
                      activeSelection.validation_status === "validation_failed") && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPendingAction({ model: activeSelection, action: "approve_override" })}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Authorized Override
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={validateSuiteMut.isPending}
                      onClick={() => validateSuiteMut.mutate(activeSelection.id)}
                    >
                      <Play className="h-3.5 w-3.5" />
                      {validateSuiteMut.isPending ? "Running Checks..." : "Run Validation Suite"}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-4 text-xs lg:grid-cols-2">
                  <div className="space-y-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="font-semibold text-slate-800">Artifact &amp; Deployment State</p>
                      <p className="mt-1 font-mono text-[11px] text-slate-600">{activeSelection.artifact_path}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Badge variant={activeSelection.artifact_exists ? "emerald" : "rose"}>
                          {activeSelection.artifact_exists ? "File Verified" : "File Missing"}
                        </Badge>
                        <Badge variant="neutral">
                          Dataset: {activeSelection.dataset_version ?? "Not specified"}
                        </Badge>
                        {activeSelection.deployed_at && (
                          <Badge variant="teal">
                            Deployed: {new Date(activeSelection.deployed_at).toLocaleString()}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {(() => {
                      const activeReport =
                        (validationResult?.id === activeSelection.id ? validationResult : null) ??
                        ((activeSelection.model_card?.validation_report as {
                          passed: boolean;
                          summary: string;
                          checks: Array<{ id: string; name: string; passed: boolean; metric: string; threshold: string; detail: string }>;
                        } | undefined) ?? null);
                      if (!activeReport) return null;
                      return (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-slate-900">Executable Validation Suite Checks</p>
                            <Badge variant={activeReport.passed ? "emerald" : "rose"}>
                              {activeReport.passed ? "ALL GATES PASSED" : "FAILED"}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-slate-600">{activeReport.summary}</p>
                          <div className="space-y-1.5">
                            {activeReport.checks?.map((c) => (
                              <div key={c.id} className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                                <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                                  {c.passed ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                  ) : (
                                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                                  )}
                                  {c.name}
                                </p>
                                <p className="pl-5 text-[11px] text-slate-500">
                                  {c.metric} · {c.threshold}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="mb-1.5 font-semibold text-slate-800">Hyperparameters</p>
                      <pre className="max-h-44 overflow-auto rounded bg-slate-950 p-2.5 text-[11px] text-emerald-300">
                        {JSON.stringify(activeSelection.hyperparameters, null, 2)}
                      </pre>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <p className="mb-1.5 font-semibold text-slate-800">Model Card &amp; Intended Use</p>
                      <pre className="max-h-44 overflow-auto rounded bg-slate-950 p-2.5 text-[11px] text-sky-200">
                        {JSON.stringify(activeSelection.model_card, null, 2)}
                      </pre>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="mb-1 font-semibold text-slate-800">Latest Evaluation Runs</p>
                      {activeSelection.evaluations.length === 0 ? (
                        <p className="text-slate-500">No evaluation runs persisted for this version.</p>
                      ) : (
                        activeSelection.evaluations.map((ev) => {
                          const s = extractMetricSummary(ev.metrics);
                          return (
                            <div key={ev.id} className="mt-1.5 rounded border border-slate-200 bg-white p-2.5">
                              <div className="flex flex-wrap justify-between gap-2 font-semibold text-slate-800">
                                <span>{ev.split_strategy}</span>
                                <span>n={ev.dataset_size} (ext={ev.external_test_size})</span>
                              </div>
                              <p className="mt-1 font-mono text-[11px] text-slate-600">
                                {Object.entries(s)
                                  .map(([k, v]) => `${k}=${v.toFixed(4)}`)
                                  .join(" · ") || "See full evaluation payload"}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </StateWrapper>

        {pendingAction && (
          <div className="sr-only" aria-hidden="true" />
        )}

        <ConfirmationDialog
          open={Boolean(pendingAction)}
          title={
            pendingAction
              ? `Confirm "${pendingAction.action.replace(/_/g, " ")}" on ${pendingAction.model.name} (v${pendingAction.model.version})`
              : ""
          }
          description={`Governance reason recorded in audit log: "${actionReason}". Unvalidated models are rejected by backend deployment guards unless marked validated or explicitly overridden.`}
          confirmLabel={pendingAction ? pendingAction.action.replace(/_/g, " ").toUpperCase() : "Confirm"}
          danger={pendingAction?.action === "deactivate" || pendingAction?.action === "approve_override"}
          loading={lifecycleMut.isPending}
          onCancel={() => setPendingAction(null)}
          onConfirm={() => {
            if (!pendingAction) return;
            lifecycleMut.mutate({
              id: pendingAction.model.id,
              action: pendingAction.action,
              reason: actionReason,
            });
          }}
        />
      </div>
    </AdminShell>
  );
}
