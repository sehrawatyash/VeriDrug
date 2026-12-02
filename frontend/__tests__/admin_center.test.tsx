import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { AdminShell } from "../src/components/admin/AdminShell";
import { ConfirmationDialog } from "../src/components/admin/ConfirmationDialog";
import AdminOverviewPage from "../src/app/admin/page";
import { AuthGateForm } from "../src/components/auth/AuthGateForm";
import { AuthProvider } from "../src/lib/auth";
import type { User } from "../src/lib/types";

const ADMIN_USER: User = {
  id: 10,
  email: "admin@veridrug.org",
  full_name: "Platform Administrator",
  organization: "VeriDrug AI Operations",
  role: "admin",
  is_active: true,
  created_at: "2026-12-02T00:00:00Z",
};

const RESEARCHER_USER: User = {
  id: 2,
  email: "researcher@veridrug.org",
  full_name: "Dr. Elena Vance",
  organization: "Institute of Molecular Pharmacology",
  role: "researcher",
  is_active: true,
  created_at: "2026-12-02T00:00:00Z",
};

function mockFetchMap(handlers: Record<string, unknown>) {
  global.fetch = vi.fn((input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    for (const [pattern, payload] of Object.entries(handlers)) {
      if (url.includes(pattern)) {
        return Promise.resolve(
          new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
    }
    return Promise.resolve(
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
  }) as unknown as typeof fetch;
}

describe("VeriDrug AI Admin Control Center", () => {
  it("passes role-bearing User object to onSuccess after login", async () => {
    mockFetchMap({
      "/auth/login": { access_token: "test-jwt", token_type: "bearer", user: ADMIN_USER },
    });

    const onSuccess = vi.fn();
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <AuthGateForm onSuccess={onSuccess} />
        </AuthProvider>
      </QueryClientProvider>
    );

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "admin@veridrug.org" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "VeriDrugAdmin2026!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In to VeriDrug/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onSuccess.mock.calls[0][0].role).toBe("admin");
    });
  });

  it("blocks non-admin roles (researcher) inside AdminShell with RBAC warning", () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={RESEARCHER_USER}>
          <AdminShell title="Protected View">
            <div>Sensitive Admin Controls</div>
          </AdminShell>
        </AuthProvider>
      </QueryClientProvider>
    );

    expect(screen.getByText(/Administrator Access Required/i)).toBeInTheDocument();
    expect(screen.queryByText("Sensitive Admin Controls")).not.toBeInTheDocument();
  });

  it("renders persistent 15-section sticky AdminShell and Admin Overview for authorized admin", async () => {
    mockFetchMap({
      "/admin-center/notifications": { unread_count: 1, items: [] },
      "/admin-center/overview": {
        summary_cards: {
          total_users: 4,
          active_users: 4,
          total_diseases: 3,
          total_compounds: 15,
          total_targets: 9,
          completed_analyses: 2,
          ai_models_count: 4,
          active_data_sources: 5,
          total_api_requests: 42,
          uptime_seconds: 3665,
        },
        ai_infrastructure: {
          active_model_name: "XGBoost Primary DTI Classifier",
          model_version: "1.0.0",
          deployment_status: "deployed",
          validation_status: "validated",
          last_training_date: "2026-12-02T06:00:00Z",
          last_evaluation_date: "2026-12-02T06:05:00Z",
          dataset_version: "chembl-dti-v1.0.0",
          prediction_service_health: "healthy",
          running_training_jobs: 0,
          failed_training_jobs: 0,
        },
        research_stages: [
          {
            key: "disease_resolution",
            label: "Disease",
            evidence_nature: "curated",
            status: "operational",
            records_processed: 3,
            projects_done: 1,
            projects_in_progress: 0,
            projects_pending: 0,
            failed_operations: 0,
          },
          {
            key: "experimental_validation",
            label: "Experimental Validation",
            evidence_nature: "experimental",
            status: "not_performed_in_platform",
            records_processed: 0,
            projects_done: 0,
            projects_in_progress: 0,
            projects_pending: 0,
            failed_operations: 0,
          },
        ],
        system_health: {
          backend_status: "healthy",
          frontend_status: "operational",
          database_connected: true,
          db_latency_ms: 1.8,
          uptime_seconds: 3665,
          cpu_usage_percent: 14.2,
          memory_usage_percent: 52.0,
          memory_used_gb: 8.3,
          memory_total_gb: 16.0,
          process_memory_mb: 210.5,
          disk_usage_percent: 45.0,
          disk_free_gb: 220.0,
          disk_total_gb: 460.0,
          total_api_requests: 42,
          api_error_count: 0,
          api_error_rate_percent: 0,
          avg_api_response_ms: 18.4,
          running_training_jobs: 0,
          failed_training_jobs: 0,
          external_sources_total: 5,
          external_sources_reachable: 5,
        },
        recent_activity: [],
        scientific_notice: "Computational predictions are research-support signals, not experimental discoveries.",
      },
    });

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={ADMIN_USER}>
          <AdminOverviewPage />
        </AuthProvider>
      </QueryClientProvider>
    );

    // Sticky dark navy sidebar & all key sections
    const aside = container.querySelector("aside");
    expect(aside?.className).toContain("lg:sticky");
    expect(screen.getByText("Software Architecture")).toBeInTheDocument();
    expect(screen.getByText("AI & ML Operations")).toBeInTheDocument();
    expect(screen.getByText("Model Registry")).toBeInTheDocument();
    expect(screen.getByText("Security & Audit Logs")).toBeInTheDocument();

    expect(await screen.findByText(/XGBoost Primary DTI Classifier/i)).toBeInTheDocument();
    expect(screen.getByText(/Scientific Governance Boundary/i)).toBeInTheDocument();
    expect(screen.getByText("Experimental Validation")).toBeInTheDocument();
  });

  it("renders ConfirmationDialog and invokes onConfirm / onCancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmationDialog
        open
        title="Confirm Model Rollback"
        description="Rolls back production DTI engine."
        confirmLabel="Confirm Rollback"
        danger
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirm Rollback" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
