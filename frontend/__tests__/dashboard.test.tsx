import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardPage from "../src/app/dashboard/page";
import { AuthProvider } from "../src/lib/auth";
import { EvidenceBadge } from "../src/components/science/EvidenceBadge";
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

describe("EvidenceBadge & Dashboard foundation", () => {
  it("renders distinct scientific provenance labels", () => {
    render(
      <div>
        <EvidenceBadge category="experimental_evidence" />
        <EvidenceBadge category="computational_prediction" />
      </div>
    );
    expect(screen.getByText("Experimental Evidence")).toBeInTheDocument();
    expect(screen.getByText("Computational Prediction")).toBeInTheDocument();
  });

  it("renders Dashboard with sticky sidebar, disclaimer, and live content when authenticated", () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            counts: { diseases: 2, targets: 5, compounds: 12, predictions: 0 },
            recent_projects: [],
            recent_predictions: [],
            model_summaries: [],
            evidence_breakdown: {},
            research_disclaimer: "Research only",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    ) as unknown as typeof fetch;

    const qc = new QueryClient();
    const { container } = render(
      <QueryClientProvider client={qc}>
        <AuthProvider initialUser={DEMO_USER}>
          <DashboardPage />
        </AuthProvider>
      </QueryClientProvider>
    );
    expect(screen.getByText("Pharmaceutical Research Command Dashboard")).toBeInTheDocument();
    expect(screen.getByText(/Research-Support Platform Only/i)).toBeInTheDocument();
    const aside = container.querySelector("aside");
    expect(aside?.className).toContain("lg:sticky");
    expect(aside?.className).toContain("lg:top-0");
    expect(aside?.className).toContain("lg:h-screen");
  });
});
