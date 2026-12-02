"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, UserPlus } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import {
  Badge,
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

export default function AuthPage() {
  const router = useRouter();
  const { user, setSession, logout, refreshUser } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("Academic Pharmacology Lab");
  const [researchFocus, setResearchFocus] = useState("Antimycobacterial & Kinase Discovery");

  const [editName, setEditName] = useState(user?.full_name || "");
  const [editOrg, setEditOrg] = useState(user?.organization || "");
  const [editFocus, setEditFocus] = useState(user?.research_focus || "");

  const authMut = useMutation({
    mutationFn: () => {
      if (mode === "login") {
        return apiFetch<TokenResp>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
      }
      return apiFetch<TokenResp>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          full_name: fullName,
          organization,
          research_focus: researchFocus,
        }),
      });
    },
    onSuccess: (res) => {
      setSession(res.access_token, res.user);
      setEditName(res.user.full_name);
      setEditOrg(res.user.organization);
      setEditFocus(res.user.research_focus || "");
    },
  });

  const updateProfileMut = useMutation({
    mutationFn: () =>
      apiFetch<User>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editName || user?.full_name,
          organization: editOrg || user?.organization,
          research_focus: editFocus || user?.research_focus,
        }),
      }),
    onSuccess: () => void refreshUser(),
  });

  return (
    <AppShell
      title="Authentication & Researcher Profile"
      subtitle="Role-based researcher authentication (Argon2 + JWT) and laboratory identity profile"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>
                  {user ? "Active Researcher Session" : mode === "login" ? "Researcher Sign In" : "Create Researcher Account"}
                </CardTitle>
                <CardDescription>
                  {user
                    ? "Authenticated via JWT Bearer token"
                    : "Public registration assigns standard researcher role; admin privileges require governance approval"}
                </CardDescription>
              </div>
              {!user && (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant={mode === "login" ? "primary" : "outline"}
                    onClick={() => setMode("login")}
                  >
                    Sign In
                  </Button>
                  <Button
                    size="sm"
                    variant={mode === "register" ? "primary" : "outline"}
                    onClick={() => setMode("register")}
                  >
                    Register
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {user ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-emerald-700" />
                      <span className="text-sm font-semibold text-emerald-950">
                        {user.full_name}
                      </span>
                    </div>
                    <Badge variant="emerald">{user.role}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-emerald-800">{user.email}</p>
                  <p className="mt-1 text-xs text-emerald-700">
                    Organization: {user.organization}
                  </p>
                </div>

                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateProfileMut.mutate();
                  }}
                >
                  <p className="text-xs font-semibold text-slate-700">
                    Update Profile Metadata
                  </p>
                  <Input
                    placeholder="Full Name"
                    value={editName || user.full_name}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <Input
                    placeholder="Organization"
                    value={editOrg || user.organization}
                    onChange={(e) => setEditOrg(e.target.value)}
                  />
                  <Input
                    placeholder="Research Focus"
                    value={editFocus || user.research_focus || ""}
                    onChange={(e) => setEditFocus(e.target.value)}
                  />
                  <div className="flex items-center justify-between pt-2">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        logout();
                        router.replace("/login");
                      }}
                    >
                      Sign Out
                    </Button>
                    <Button type="submit" size="sm" disabled={updateProfileMut.isPending}>
                      {updateProfileMut.isPending ? "Saving..." : "Save Profile"}
                    </Button>
                  </div>
                </form>
              </div>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  authMut.mutate();
                }}
              >
                {mode === "register" && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Full Name
                      </label>
                      <Input
                        required
                        placeholder="Dr. Ada Lovelace"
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
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Email Address
                  </label>
                  <Input
                    required
                    type="email"
                    placeholder="researcher@veridrug.org"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <Input
                    required
                    type="password"
                    minLength={8}
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                {authMut.isError && (
                  <p className="text-xs text-rose-700">
                    {(authMut.error as Error).message}
                  </p>
                )}

                <Button type="submit" className="w-full" disabled={authMut.isPending}>
                  {mode === "login" ? (
                    <>
                      <KeyRound className="h-4 w-4" />
                      {authMut.isPending ? "Signing in..." : "Sign In"}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      {authMut.isPending ? "Creating Account..." : "Register Researcher"}
                    </>
                  )}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Security & Access Control Policy</CardTitle>
            <CardDescription>
              How VeriDrug protects experimental records, predictions, and evaluation keys
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-slate-600">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="font-semibold text-slate-900">Cryptographic Password Hashing</p>
              <p className="mt-1">
                Passwords are salted and hashed with Argon2 via Passlib. Plaintext credentials are never stored or logged.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="font-semibold text-slate-900">Role-Based Permissions (RBAC)</p>
              <p className="mt-1">
                Standard <code>researcher</code> accounts can run discovery workflows, DTI predictions, unfamiliar disease queries, and generate reports. <code>admin</code> accounts govern user lists, model retraining triggers, source sync policies, and full audit-log inspection.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="font-semibold text-slate-900">Hidden Benchmark Isolation</p>
              <p className="mt-1">
                Historical TB ground-truth answer keys reside in an isolated server-side table and are never serialized to browser payloads or public endpoints.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
