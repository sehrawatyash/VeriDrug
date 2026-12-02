"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle, FlaskConical, KeyRound, ShieldCheck, UserPlus } from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

interface TokenResp {
  access_token: string;
  token_type: string;
  user: User;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthGateForm({ onSuccess }: { onSuccess?: (user: User) => void }) {
  const { setSession } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("Academic Pharmacology Lab");
  const [researchFocus, setResearchFocus] = useState("Antimycobacterial & Kinase Discovery");
  const [validationError, setValidationError] = useState<string | null>(null);

  const authMut = useMutation({
    mutationFn: () => {
      if (mode === "login") {
        return apiFetch<TokenResp>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: email.trim(), password }),
        });
      }
      return apiFetch<TokenResp>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          organization: organization.trim(),
          research_focus: researchFocus.trim(),
        }),
      });
    },
    onSuccess: (res) => {
      setValidationError(null);
      setSession(res.access_token, res.user);
      onSuccess?.(res.user);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!email.trim() || !EMAIL_RE.test(email.trim())) {
      setValidationError("Please enter a valid researcher email address.");
      return;
    }
    if (!password) {
      setValidationError("Please enter your password.");
      return;
    }
    if (mode === "register") {
      if (fullName.trim().length < 2) {
        setValidationError("Full name must be at least 2 characters.");
        return;
      }
      if (password.length < 8) {
        setValidationError("Password must be at least 8 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setValidationError("Passwords do not match.");
        return;
      }
    }
    authMut.mutate();
  };

  const errorMessage =
    validationError ||
    (authMut.isError ? (authMut.error as Error).message : null);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-600 text-white shadow-lg">
            <FlaskConical className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            VeriDrug <span className="text-teal-400">AI</span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Molecule Intelligence &amp; Computational Pharmaceutical Research Platform
          </p>
        </div>

        <Card className="border-slate-800 bg-white shadow-2xl">
          <CardHeader className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
              <Button
                type="button"
                size="sm"
                className="w-full"
                variant={mode === "login" ? "primary" : "ghost"}
                onClick={() => {
                  setMode("login");
                  setValidationError(null);
                  authMut.reset();
                }}
              >
                Sign In
              </Button>
              <Button
                type="button"
                size="sm"
                className="w-full"
                variant={mode === "register" ? "primary" : "ghost"}
                onClick={() => {
                  setMode("register");
                  setValidationError(null);
                  authMut.reset();
                }}
              >
                Register
              </Button>
            </div>
            <div>
              <CardTitle className="text-base">
                {mode === "login" ? "Researcher Sign In" : "Register Researcher Account"}
              </CardTitle>
              <CardDescription className="mt-1">
                {mode === "login"
                  ? "Sign in with your verified credentials to access the platform"
                  : "Create a researcher account (Argon2-hashed, JWT-authenticated)"}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                <div>
                  <p className="font-semibold">Authentication Error</p>
                  <p className="mt-0.5">{errorMessage}</p>
                </div>
              </div>
            )}

            <form noValidate className="space-y-3" onSubmit={handleSubmit}>
              {mode === "register" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Full Name
                    </label>
                    <Input
                      placeholder="Dr. Elena Vance"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Organization
                      </label>
                      <Input
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Research Focus
                      </label>
                      <Input
                        value={researchFocus}
                        onChange={(e) => setResearchFocus(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="login-email" className="mb-1 block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="researcher@veridrug.org"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="login-password" className="mb-1 block text-xs font-medium text-slate-700">
                  Password
                </label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder={mode === "login" ? "Enter your password" : "Minimum 8 characters"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {mode === "register" && (
                <div>
                  <label htmlFor="confirm-password" className="mb-1 block text-xs font-medium text-slate-700">
                    Confirm Password
                  </label>
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              )}

              <Button type="submit" className="w-full" disabled={authMut.isPending}>
                {mode === "login" ? (
                  <>
                    <KeyRound className="h-4 w-4" />
                    {authMut.isPending ? "Signing In..." : "Sign In to VeriDrug"}
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    {authMut.isPending ? "Creating Account..." : "Create Researcher Account"}
                  </>
                )}
              </Button>
            </form>

            {mode === "login" && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                  Verified Evaluation Credentials
                </div>
                <p className="mt-1">
                  Researcher: <code className="font-mono">researcher@veridrug.org</code> /{" "}
                  <code className="font-mono">VeriDrugLab2026!</code>
                </p>
                <p className="mt-0.5">
                  Admin: <code className="font-mono">admin@veridrug.org</code> /{" "}
                  <code className="font-mono">VeriDrugAdmin2026!</code>
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEmail("researcher@veridrug.org");
                      setPassword("VeriDrugLab2026!");
                      setValidationError(null);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Fill Researcher
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail("admin@veridrug.org");
                      setPassword("VeriDrugAdmin2026!");
                      setValidationError(null);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Fill Admin
                  </button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-[11px] text-slate-500">
          Research-support platform only — not for clinical diagnosis or prescribing.
        </p>
      </div>
    </div>
  );
}
