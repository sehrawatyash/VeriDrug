import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthGateForm } from "../src/components/auth/AuthGateForm";
import RootEntryPage from "../src/app/page";
import { AuthProvider } from "../src/lib/auth";

describe("Authentication Gate & Login Validation", () => {
  it("shows Login page at the very starting when unauthenticated", async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <RootEntryPage />
        </AuthProvider>
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(screen.getByText(/Redirecting to login/i)).toBeInTheDocument();
    });
  });

  it("displays explicit validation error on invalid email or missing password", async () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <AuthGateForm />
        </AuthProvider>
      </QueryClientProvider>
    );

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "invalid-email" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In to VeriDrug/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please enter a valid researcher email address."
    );
  });

  it("displays server error alert when wrong login credentials are submitted", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: "Invalid email or password." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      )
    ) as unknown as typeof fetch;

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <AuthGateForm />
        </AuthProvider>
      </QueryClientProvider>
    );

    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "researcher@veridrug.org" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "WrongPassword999" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In to VeriDrug/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password.");
    });
  });
});
