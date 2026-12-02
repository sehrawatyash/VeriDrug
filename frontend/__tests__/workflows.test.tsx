import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StateWrapper } from "../src/components/science/StateWrapper";
import HistoricalTbPage from "../src/app/historical-tb/page";
import DemoPage from "../src/app/demo/page";
import MlEvaluationPage from "../src/app/ml-evaluation/page";
import DtiPredictionPage from "../src/app/dti-prediction/page";
import { AuthProvider } from "../src/lib/auth";
import type { User } from "../src/lib/types";

const DEMO_USER: User = {
  id: 1,
  email: "researcher@veridrug.org",
  full_name: "Dr. Elena Vance",
  organization: "Institute of Molecular Pharmacology",
  role: "researcher",
  is_active: true,
  created_at: "2026-12-02T00:00:00Z",
};

describe("Frontend Scientific States & Core Pages", () => {
  it("StateWrapper handles loading, error, empty, and content states accurately", () => {
    const { rerender } = render(
      <StateWrapper isLoading={true}>
        <div>Loaded</div>
      </StateWrapper>
    );
    expect(screen.getByText(/Loading verified scientific records/i)).toBeInTheDocument();

    rerender(
      <StateWrapper isLoading={false} error={new Error("API timeout")}>
        <div>Loaded</div>
      </StateWrapper>
    );
    expect(screen.getByText("Data Retrieval Error")).toBeInTheDocument();
    expect(screen.getByText("API timeout")).toBeInTheDocument();

    rerender(
      <StateWrapper isLoading={false} isEmpty={true} emptyTitle="Empty dataset">
        <div>Loaded</div>
      </StateWrapper>
    );
    expect(screen.getByText("Empty dataset")).toBeInTheDocument();

    rerender(
      <StateWrapper isLoading={false} isEmpty={false}>
        <div>Verified Scientific Output</div>
      </StateWrapper>
    );
    expect(screen.getByText("Verified Scientific Output")).toBeInTheDocument();
  });

  it("Historical TB page prominently renders 1999-12-31 strict cutoff banner", () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ cutoff_date: "1999-12-31", permitted_records: 7, excluded_post_cutoff_records: 4, excluded_audit_summary: [], benchmarks: [], recent_evaluations: [], records: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    ) as unknown as typeof fetch;

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={DEMO_USER}>
          <HistoricalTbPage />
        </AuthProvider>
      </QueryClientProvider>
    );
    expect(screen.getByText(/STRICT INFORMATION CUTOFF: 31 DECEMBER 1999/i)).toBeInTheDocument();
  });

  it("Demo presentation page renders initialize CTA", () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ initialized: true, evaluated_models_count: 4, rubric_alignment: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    ) as unknown as typeof fetch;

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={DEMO_USER}>
          <DemoPage />
        </AuthProvider>
      </QueryClientProvider>
    );
    expect(screen.getByText("Initialize Complete Demo")).toBeInTheDocument();
  });

  it("ML Evaluation page displays 5-fold CV, Zero Leakage Audit, and executes Live Validation Suite", async () => {
    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    const mockModels = [
      {
        id: 1,
        name: "XGBoost DTI Primary",
        model_type: "xgboost_dti",
        version: "1.0.0",
        algorithm: "XGBoost Classifier",
        task_type: "classification",
        deployment_status: "deployed",
        validation_status: "validated",
        training_dataset_desc: "Quality-controlled ChEMBL bioactivity dataset",
        feature_spec: {
          compound_morgan_bits: 1024,
          compound_descriptors: ["MolWt", "MolLogP"],
          protein_features: ["AAC_20"],
          total_feature_dim: 1064,
          esm2_embeddings_enabled: false,
        },
        hyperparameters: { threshold: 0.4, top_features: [{ feature: "Morgan_1", importance: 0.12 }] },
        model_card: {
          intended_use: "Exploratory DTI prioritization only.",
          split_strategy: "StratifiedGroupKFold(n_splits=10)",
          cv_metrics: {
            cv_strategy: "5-fold StratifiedGroupKFold (Bemis-Murcko scaffold)",
            n_splits: 5,
            roc_auc_mean: 0.9021,
            roc_auc_std: 0.0095,
            pr_auc_mean: 0.9074,
            pr_auc_std: 0.0181,
            f1_mean: 0.8066,
            f1_std: 0.0194,
            brier_mean: 0.1293,
            brier_std: 0.0109,
            folds: [
              { fold: 1, n_test: 100, roc_auc: 0.91, pr_auc: 0.91, f1: 0.81 },
              { fold: 2, n_test: 100, roc_auc: 0.90, pr_auc: 0.90, f1: 0.80 },
              { fold: 3, n_test: 100, roc_auc: 0.89, pr_auc: 0.90, f1: 0.80 },
              { fold: 4, n_test: 100, roc_auc: 0.91, pr_auc: 0.91, f1: 0.81 },
              { fold: 5, n_test: 100, roc_auc: 0.90, pr_auc: 0.91, f1: 0.81 },
            ],
          },
          leakage_audit: {
            shared_scaffolds_train_val: 0,
            shared_scaffolds_train_test: 0,
            shared_scaffolds_train_external: 0,
            shared_scaffolds_test_external: 0,
            zero_scaffold_leakage: true,
            train_pos_rate: 0.5,
            val_pos_rate: 0.5,
            test_pos_rate: 0.5,
            external_pos_rate: 0.5,
          },
        },
        limitations: "Scaffold extrapolation caution.",
        evaluations: [
          {
            id: 10,
            split_strategy: "scaffold_test",
            dataset_size: 2000,
            train_size: 1400,
            val_size: 200,
            test_size: 200,
            external_test_size: 200,
            positive_count: 1000,
            negative_count: 1000,
            threshold: 0.4,
            metrics: {
              roc_auc: 0.9425,
              pr_auc: 0.9197,
              precision: 0.88,
              recall: 0.91,
              f1: 0.8957,
              brier_score: 0.082,
              confusion_matrix: [
                [90, 10],
                [9, 91],
              ],
              roc_curve: [
                { x: 0, y: 0 },
                { x: 1, y: 1 },
              ],
              pr_curve: [
                { x: 0, y: 1 },
                { x: 1, y: 0.5 },
              ],
              calibration_bins: [{ bin: "0.0-0.2", mean_predicted: 0.1, fraction_positive: 0.1, count: 20 }],
            },
            evaluated_at: "2026-12-02T12:00:00Z",
          },
        ],
      },
    ];

    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/ml/validate") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              overall_passed: true,
              validated_at: "2026-12-02T12:05:00Z",
              version: "1.0.0",
              models_checked: 4,
              results: [
                {
                  passed: true,
                  validated_at: "2026-12-02T12:05:00Z",
                  model_type: "xgboost_dti",
                  version: "1.0.0",
                  artifact_path: "app/ml/artifacts/xgb_dti_v1.0.0.joblib",
                  summary: "5/5 validation gates passed",
                  live_metrics: {},
                  checks: [
                    {
                      id: "zero_scaffold_leakage",
                      name: "Zero Scaffold Leakage Gate",
                      passed: true,
                      metric: "0 shared",
                      threshold: "== 0",
                      detail: "Verified",
                    },
                  ],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(mockModels), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }) as unknown as typeof fetch;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={DEMO_USER}>
          <MlEvaluationPage />
        </AuthProvider>
      </QueryClientProvider>
    );

    const runBtn = screen.getByRole("button", { name: /Run Live Validation Suite/i });
    expect(runBtn).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/5-Fold Stratified Scaffold Cross-Validation/i)).toBeInTheDocument();
      expect(screen.getByText("0% Leakage Verified")).toBeInTheDocument();
    });

    fireEvent.click(runBtn);

    await waitFor(() => {
      expect(screen.getByText(/Live Validation Suite Output \(4 Models Checked\)/i)).toBeInTheDocument();
      expect(screen.getByText("Zero Scaffold Leakage Gate")).toBeInTheDocument();
    });
  });

  it("DTI Prediction page supports matched presets, algorithm selection, and multi-model breakdown", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/targets")) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { id: 1, symbol: "InhA", name: "Enoyl-[acyl-carrier-protein] reductase", uniprot_id: "P9WGR1" },
              { id: 2, symbol: "EGFR", name: "Epidermal growth factor receptor", uniprot_id: "P00533" },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.includes("/compounds")) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      if (url.includes("/ml/predict") && init?.method === "POST") {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              prediction_id: 99,
              svg: "<svg></svg>",
              canonical_smiles: "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
              target_name: "EGFR — Epidermal growth factor receptor",
              protein_uniprot_id: "P00533",
              model_version: "1.0.0",
              model_type: "rf_baseline",
              model_validation_status: "validated",
              algorithm: "Random Forest DTI Baseline",
              raw_score: 0.89,
              calibrated_probability: 0.89,
              decision_threshold: 0.47,
              decision_label: "Predicted Active",
              consensus_probability: 0.91,
              model_breakdown: [
                {
                  model_type: "xgboost_dti",
                  algorithm: "XGBoost DTI Classifier (Platt-Calibrated)",
                  raw_score: 0.93,
                  calibrated_probability: 0.94,
                  decision_threshold: 0.4,
                  decision_label: "Predicted Active",
                },
                {
                  model_type: "rf_baseline",
                  algorithm: "Random Forest DTI Baseline",
                  raw_score: 0.89,
                  calibrated_probability: 0.89,
                  decision_threshold: 0.47,
                  decision_label: "Predicted Active",
                },
                {
                  model_type: "deep_dti",
                  algorithm: "DeepDTI Dual-Encoder Neural MLP",
                  raw_score: 0.9,
                  calibrated_probability: 0.9,
                  decision_threshold: 0.54,
                  decision_label: "Predicted Active",
                },
              ],
              predicted_pchembl: 8.12,
              applicability_domain_similarity: 0.92,
              applicability_warning: null,
              molecular_descriptors: { MolWt: 446.9 },
              local_feature_signals: [{ feature: "MolLogP", value: 4.2, impact: 0.045, direction: "increases_activity" }],
              inference_ms: 14.2,
              evidence_category: "computational_prediction",
              disclaimer: "Computational prediction only.",
              created_at: "2026-12-02T12:10:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={DEMO_USER}>
          <DtiPredictionPage />
        </AuthProvider>
      </QueryClientProvider>
    );

    expect(screen.getByRole("button", { name: "Gefitinib -> EGFR" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Imatinib -> ABL1" })).toBeInTheDocument();

    const modelSelect = screen.getByLabelText("Select ML classifier");
    fireEvent.change(modelSelect, { target: { value: "rf_baseline" } });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Predict DTI/i })).not.toBeDisabled();
    });
    fireEvent.click(screen.getByRole("button", { name: /Predict DTI/i }));

    await waitFor(() => {
      expect(screen.getByText("Cross-Model Comparison on This Pair")).toBeInTheDocument();
      expect(screen.getByText("Local Molecular Drivers for This Prediction")).toBeInTheDocument();
    });

    const predictCall = fetchMock.mock.calls.find(
      ([u, init]) => String(u).endsWith("/ml/predict") && init?.method === "POST"
    );
    expect(predictCall).toBeTruthy();
    const sentBody = JSON.parse(String(predictCall?.[1]?.body));
    expect(sentBody.model_type).toBe("rf_baseline");
    expect(sentBody.target_id).toBe(2);
  });
});
