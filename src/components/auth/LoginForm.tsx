"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/client-api";
import type { SessionUser } from "@/lib/types";

const DEMO_ACCOUNTS: { email: string; role: string }[] = [
  { email: "kofi.asante@asanteridge.com", role: "Worker (PWA)" },
  { email: "yaw.owusu@asanteridge.com", role: "Site supervisor" },
  { email: "ama.boakye@asanteridge.com", role: "Finance officer" },
  { email: "efua.hanson@asanteridge.com", role: "Accountant" },
  { email: "kwame.mensah@asanteridge.com", role: "Administrator" },
];

export default function LoginForm({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const [email, setEmail] = useState("kofi.asante@asanteridge.com");
  const [password, setPassword] = useState("Demo-2026-GH");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ user: SessionUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      onLogin(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50">
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-4">
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-tight">Receipt &amp; Expense Control</h1>
            <p className="text-sm text-zinc-500 mt-1">Asante Ridge Construction Ltd &mdash; Ghana</p>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Sign in</CardTitle>
              <CardDescription>Individual accounts with role-based authorization.</CardDescription>
            </CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={submit}>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
                {error && <p className="text-xs text-rose-600">{error}</p>}
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Signing in…" : "Sign in"}
                </Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-zinc-500">Demo accounts (password: Demo-2026-GH)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  type="button"
                  onClick={() => {
                    setEmail(a.email);
                    setPassword("Demo-2026-GH");
                  }}
                  className="w-full flex items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-zinc-100 transition-colors text-left"
                >
                  <span className="font-medium text-zinc-700">{a.email}</span>
                  <span className="text-zinc-400">{a.role}</span>
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
