"use client";

/**
 * "My submissions" — the worker's own expense list (server forces own-scope via
 * ?mine=1). Tapping a card opens the full detail view with statuses, documents
 * and any returned-for-clarification reason.
 */
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, ClipboardList, Loader2, Paperclip, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/client-api";
import type { ExpenseRecord } from "@/lib/types";
import {
  EvidenceChip,
  StatusChip,
  errorMessage,
  formatDate,
  formatGHS,
  isAuthError,
} from "./shared";

export default function MySubmissions({
  onAuthError,
  onOpen,
  refreshSignal,
}: {
  onAuthError: () => void;
  onOpen: (expenseId: string) => void;
  refreshSignal?: number;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<ExpenseRecord[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      setError(null);
      try {
        const res = await api<{ rows: ExpenseRecord[]; total: number }>("/api/expenses?mine=1&pageSize=50");
        setRows(res.rows);
        setTotal(res.total);
      } catch (err) {
        if (isAuthError(err)) {
          onAuthError();
          return;
        }
        setError(errorMessage(err));
        if (!quiet) toast({ title: "Could not load your submissions", description: errorMessage(err), variant: "destructive" });
      } finally {
        setLoading(false);
      }
    },
    [onAuthError, toast],
  );

  useEffect(() => {
    void load();
  }, [refreshSignal]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-zinc-900">
          My submissions
          {total !== null ? <span className="ml-2 text-xs font-normal text-zinc-500">showing {Math.min(rows?.length ?? 0, 50)} of {total}</span> : null}
        </p>
        <Button variant="outline" size="sm" className="min-h-9" disabled={loading} onClick={() => void load()}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh
        </Button>
      </div>

      {error ? (
        <Card className="border-rose-300 bg-rose-50">
          <CardContent className="space-y-2 pt-6">
            <p className="text-sm font-medium text-rose-800">Could not load your submissions</p>
            <p className="text-sm text-rose-700">{error}</p>
            <Button variant="outline" className="min-h-11 border-rose-300" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {loading && !rows ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Card key={i}>
              <CardContent className="space-y-2 pt-6">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {rows && rows.length === 0 && !error ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 pt-8 pb-8 text-center">
            <ClipboardList className="h-8 w-8 text-zinc-300" />
            <p className="text-sm font-medium text-zinc-700">No submissions yet</p>
            <p className="text-xs text-zinc-500">Your purchases will appear here after you record them.</p>
          </CardContent>
        </Card>
      ) : null}

      {rows
        ? rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onOpen(r.id)}
              className="block w-full rounded-xl text-left focus-visible:ring-2 focus-visible:ring-emerald-600"
              aria-label={`Open ${r.internal_id}`}
            >
              <Card className="transition-colors hover:bg-zinc-50">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-zinc-700">{r.internal_id}</span>
                    <span className="flex items-center gap-1.5">
                      <EvidenceChip type={r.evidence_type} />
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-zinc-800">{r.description}</p>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold text-zinc-900">{formatGHS(r.amount)}</span>
                    <span className="text-xs text-zinc-500">{formatDate(r.transaction_date)}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                    {r.project_code ? <Badge variant="outline" className="text-[11px] text-zinc-600">{r.project_code}</Badge> : null}
                    {r.supplier_display ? <span className="max-w-[45%] truncate">{r.supplier_display}</span> : null}
                    {(r.document_count ?? 0) > 0 ? (
                      <span className="flex items-center gap-1">
                        <Paperclip className="h-3 w-3" />
                        {r.document_count}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <StatusChip value={r.operational_status} />
                    <StatusChip value={r.finance_status} />
                    <StatusChip value={r.physical_status} />
                  </div>
                </CardContent>
              </Card>
            </button>
          ))
      : null}
    </div>
  );
}
