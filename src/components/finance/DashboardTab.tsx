"use client";

/** Dashboard tab — month KPIs and project / supplier / category breakdowns. */

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/client-api";
import {
  currentMonth,
  errMessage,
  ErrorBanner,
  formatGhs,
  type SummaryData,
} from "./finance-shared";

function KpiCard({ label, value, tone }: { label: string; value: string; tone?: "emerald" | "amber" | "rose" }) {
  const valueClass =
    tone === "emerald"
      ? "text-emerald-700"
      : tone === "amber"
        ? "text-amber-700"
        : tone === "rose"
          ? "text-rose-700"
          : "text-zinc-900";
  return (
    <Card className="py-3">
      <CardContent className="px-3">
        <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">{label}</div>
        <div className={`mt-1 text-xl font-semibold tabular-nums ${valueClass}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

function BreakdownTable({
  title,
  rows,
}: {
  title: string;
  rows: { name: string; n: number; total: string }[];
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold text-zinc-700">{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {rows.length === 0 ? (
          <p className="px-6 pb-4 text-sm text-zinc-400">No transactions this month.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Transactions</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.name}>
                  <TableCell className="max-w-[220px] truncate font-medium text-zinc-700" title={r.name}>
                    {r.name}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.n}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatGhs(r.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardTab({ refreshKey }: { refreshKey: number }) {
  const [month, setMonth] = useState<string>(currentMonth());
  const [result, setResult] = useState<{ key: string; data: SummaryData } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);

  const requestKey = `${month}|${refreshKey}`;
  const summary = result && result.key === requestKey ? result.data : null;
  const loading = !summary;
  const visibleError = error && error.key === requestKey ? error.message : null;

  useEffect(() => {
    let cancelled = false;
    const key = requestKey;
    api<SummaryData>(`/api/reports/summary?month=${encodeURIComponent(month)}`)
      .then((d) => {
        if (!cancelled) {
          setResult({ key, data: d });
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError({ key, message: errMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [month, refreshKey, requestKey]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          Month
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-44"
          />
        </label>
      </div>

      {visibleError ? <ErrorBanner message={visibleError} /> : null}

      {loading && !summary ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      ) : summary ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <KpiCard label={`Total ${summary.month}`} value={formatGhs(summary.total_expenses)} tone="emerald" />
            <KpiCard label="Transactions submitted" value={String(summary.count_submitted)} />
            <KpiCard label="Pending supervisor" value={String(summary.pending_supervisor)} tone="amber" />
            <KpiCard label="Pending finance" value={String(summary.pending_finance)} tone="amber" />
            <KpiCard label="Pending tax review" value={String(summary.pending_tax)} tone="amber" />
            <KpiCard label="Missing invoices" value={String(summary.missing_invoice)} tone="rose" />
            <KpiCard label="Missing physical originals" value={String(summary.missing_originals)} tone="rose" />
            <KpiCard label="Unverified documents" value={String(summary.unverified)} tone="amber" />
            <KpiCard label="Petty cash transactions" value={String(summary.petty_cash)} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <BreakdownTable
              title="By project"
              rows={(summary.by_project ?? []).map((p) => ({ name: p.project, n: p.n, total: p.total }))}
            />
            <BreakdownTable
              title="By supplier"
              rows={(summary.by_supplier ?? []).map((s) => ({ name: s.supplier, n: s.n, total: s.total }))}
            />
            <BreakdownTable
              title="By category"
              rows={(summary.by_category ?? []).map((c) => ({ name: c.category, n: c.n, total: c.total }))}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}
