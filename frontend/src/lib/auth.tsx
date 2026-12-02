"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { apiFetch, getStoredToken, setStoredToken } from "./api";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  activeProjectId: number | null;
  setActiveProjectId: (id: number | null) => void;
  setSession: (token: string, user: User) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: User | null;
}) {
  const [user, setUser] = useState<User | null>(initialUser);
  const [loading, setLoading] = useState(!initialUser);
  const [activeProjectId, setActiveProjectIdState] = useState<number | null>(null);

  const setActiveProjectId = (id: number | null) => {
    setActiveProjectIdState(id);
    if (typeof window !== "undefined" && typeof window.localStorage?.setItem === "function") {
      if (id !== null) {
        window.localStorage.setItem("veridrug_active_project", String(id));
      } else {
        window.localStorage.removeItem("veridrug_active_project");
      }
    }
  };

  const refreshUser = async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(initialUser);
      setLoading(false);
      return;
    }
    try {
      const me = await apiFetch<User>("/auth/me");
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.localStorage?.getItem === "function") {
      const savedProj = window.localStorage.getItem("veridrug_active_project");
      if (savedProj) {
        const parsed = Number(savedProj);
        if (!Number.isNaN(parsed)) setActiveProjectIdState(parsed);
      }
    }
    if (!initialUser) {
      void refreshUser();
    } else {
      setLoading(false);
    }

    const onUnauthorized = () => {
      setStoredToken(null);
      setUser(null);
    };
    window.addEventListener("veridrug:unauthorized", onUnauthorized);
    return () => window.removeEventListener("veridrug:unauthorized", onUnauthorized);
  }, []);

  const setSession = (token: string, u: User) => {
    setStoredToken(token);
    setUser(u);
    setLoading(false);
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setActiveProjectId(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        activeProjectId,
        setActiveProjectId,
        setSession,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
