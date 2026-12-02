"use client";

import React, { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import { AuthGateForm } from "@/components/auth/AuthGateForm";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

function getDefaultRouteForUser(u: User, requestedNext: string | null): string {
  const isAdmin = u.role === "admin" || u.role === "super_admin";
  if (requestedNext && requestedNext.startsWith("/")) {
    if (!isAdmin && requestedNext.startsWith("/admin")) {
      return "/dashboard";
    }
    return requestedNext;
  }
  return isAdmin ? "/admin" : "/dashboard";
}

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();
  const nextParam = searchParams.get("next");

  useEffect(() => {
    if (!loading && user) {
      router.replace(getDefaultRouteForUser(user, nextParam));
    }
  }, [user, loading, nextParam, router]);

  if (loading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-teal-400" />
          <span>{user ? "Entering VeriDrug workspace..." : "Checking authentication session..."}</span>
        </div>
      </div>
    );
  }

  return (
    <AuthGateForm
      onSuccess={(loggedInUser) => {
        router.replace(getDefaultRouteForUser(loggedInUser, nextParam));
      }}
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
          Loading VeriDrug Login...
        </div>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
