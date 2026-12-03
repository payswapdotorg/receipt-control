"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/client-api";
import LoginForm from "@/components/auth/LoginForm";
import WorkerApp from "@/components/worker/WorkerApp";
import FinanceApp from "@/components/finance/FinanceApp";
import type { SessionUser } from "@/lib/types";

export default function Home() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailId] = useState(() =>
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("expense") : null,
  );

  useEffect(() => {
    fetch("/api/auth/me", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUser(d?.user ?? null))
      .catch(() => null)
      .finally(() => setLoading(false));
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => null);
    }
  }, []);

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      /* session already gone */
    }
    setUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50">
        <div className="text-sm text-zinc-500 animate-pulse">Loading Receipt Control…</div>
      </div>
    );
  }
  if (!user) {
    return (
      <LoginForm
        onLogin={(u) => {
          setUser(u);
          window.history.replaceState({}, "", "/");
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50">
      <header className="border-b bg-white sticky top-0 z-30">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8 flex items-center gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white text-xs font-bold">RC</span>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold truncate">Receipt &amp; Expense Control</h1>
              <p className="text-[11px] text-zinc-500 truncate">{user.company_name}</p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Badge variant="outline" className="font-normal capitalize hidden sm:inline-flex">{user.role}</Badge>
            <span className="text-xs text-zinc-500 hidden md:inline">{user.name}</span>
            <Button variant="outline" size="sm" onClick={logout}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        {user.role === "worker" ? (
          <WorkerApp user={user} detailId={detailId} />
        ) : (
          <FinanceApp user={user} detailId={detailId} />
        )}
      </main>

      <footer className="mt-auto border-t bg-white">
        <div className="mx-auto max-w-7xl px-4 py-3 text-[11px] text-zinc-500 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2">
          <span>
            Records retained {user.retention_years}+ years (Act 915 s.27) &middot; every transaction carries a permanent internal ID
          </span>
          <span className="text-zinc-400">Ghana VAT Act 2025 (Act 1151) configurable rates &middot; accountant-approved tax policy</span>
        </div>
      </footer>
    </div>
  );
}
