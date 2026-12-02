"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { apiFetch, setStoredToken } from "@/lib/api";
import { clearAllCache, setCacheUserScope } from "@/lib/cache";
import { getWorkspaceHome, isHiringRole, isHrRole, isInternalRole } from "@/lib/roles";
import type { UserRole } from "@/lib/roles";

export type { UserRole };
// Re-exported so every existing `import { isHrRole } from "@/context/AuthContext"`
// keeps working unchanged — src/lib/roles.ts is now the single source of truth.
export { isHrRole, isHiringRole, isInternalRole };

/** @deprecated use `getWorkspaceHome` from "@/lib/roles" */
export function getDefaultHomeRoute(role?: string | null): string {
  return getWorkspaceHome(role);
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive?: boolean;
}

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole | "Recruiter";
  }) => Promise<AuthUser>;
  logout: (redirectTo?: string) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ success: boolean; user: AuthUser }>("/auth/me");
      if (res?.success && res.user) {
        setCacheUserScope(res.user.id);
        setUser(res.user);
        setStatus("authenticated");
      } else {
        setCacheUserScope(null);
        setUser(null);
        setStatus("unauthenticated");
      }
    } catch {
      setCacheUserScope(null);
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const res = await apiFetch<{ success: boolean; user: AuthUser; token?: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.token) setStoredToken(res.token);
    setCacheUserScope(res.user.id);
    setUser(res.user);
    setStatus("authenticated");
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      role: UserRole | "Recruiter";
    }): Promise<AuthUser> => {
      const res = await apiFetch<{ success: boolean; user: AuthUser; token?: string }>(
        "/auth/register",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      if (res.token) setStoredToken(res.token);
      setCacheUserScope(res.user.id);
      setUser(res.user);
      setStatus("authenticated");
      return res.user;
    },
    []
  );

  const logout = useCallback(async (redirectTo = "/") => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors during logout
    } finally {
      await clearAllCache();
      setCacheUserScope(null);
      setStoredToken(null);
      setUser(null);
      setStatus("unauthenticated");
      if (typeof window !== "undefined") {
        window.location.href = redirectTo;
      }
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, status, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
