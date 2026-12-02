import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StateWrapper } from "../src/components/science/StateWrapper";
import HistoricalTbPage from "../src/app/historical-tb/page";
import DemoPage from "../src/app/demo/page";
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
});
