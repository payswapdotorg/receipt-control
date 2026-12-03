"use client";

/** Review queues — pending supervisor, pending finance, missing originals/invoices, unverified, exceptions. */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Check, RotateCcw } from "lucide-react";
import { api } from "@/lib/client-api";
import type { ExpenseRecord, SessionUser } from "@/lib/types";
import {
  currentMonth,
  errMessage,
  ErrorBanner,
  EvidenceChip,
  expenseAction,
  ExpensesPage,
  FINANCE_LABELS,
  formatGhs,
  OkNote,
  OPERATIONAL_LABELS,
  QUEUE_LABELS,
  QUEUES,
  StatusChip,
  truncate,
} from "./finance-shared";

/** One queue row; carries inline quick actions for the two verification queues. */
function QueueRow({
  row,
  queue,
  user,
  onOpen,
  onChanged,
}: {
  row: ExpenseRecord;
  queue: string;
  user: SessionUser;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const isSupervisorQueue = queue === "pending_supervisor";
  const canOperational = user.role === "supervisor" || user.role === "admin";
  const canFinance = user.role === "finance" || user.role === "admin";
  const showQuickActions = (isSupervisorQueue && canOperational) || (queue === "pending_finance" && canFinance);

  const decide = async (decision: "approve" | "return" | "reject") => {
    setError(null);
    setOk(null);
    setBusy(true);
    try {
      await expenseAction(row.id, {
        action: isSupervisorQueue ? "verify_operational" : "verify_finance",
        decision,
        comment: comment.trim(),
      });
      setOk(`${decision === "approve" ? "Approved" : decision === "return" ? "Returned" : "Rejected"}.`);
      setComment("");
      onChanged();
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TableRow className={showQuickActions ? "" : "cursor-pointer"} onClick={() => !showQuickActions && onOpen(row.id)}>
        <TableCell className="font-mono text-xs whitespace-nowrap">
          {row.internal_id}
          {row.voided ? (
            <span className="ml-1 rounded bg-rose-100 px-1 text-[10px] font-semibold text-rose-700">VOID</span>
          ) : null}
        </TableCell>
        <TableCell className="whitespace-nowrap">{row.transaction_date.slice(0, 10)}</TableCell>
        <TableCell className="max-w-[150px] truncate" title={row.supplier_display ?? undefined}>
          {row.supplier_display ?? row.supplier_name ?? <span className="text-zinc-300">—</span>}
        </TableCell>
        <TableCell className="whitespace-nowrap">{row.project_code ?? <span className="text-zinc-300">—</span>}</TableCell>
        <TableCell className="text-right font-medium tabular-nums">{formatGhs(row.amount)}</TableCell>
        <TableCell><EvidenceChip value={row.evidence_type} /></TableCell>
        <TableCell>
          <StatusChip value={row.operational_status} map={OPERATIONAL_LABELS} />
          <div className="mt-1"><StatusChip value={row.finance_status} map={FINANCE_LABELS} /></div>
        </TableCell>
        <TableCell className="max-w-[200px] truncate text-zinc-600" title={row.description}>
          {truncate(row.description)}
        </TableCell>
        <TableCell>
          <Button variant="outline" size="sm" onClick={() => onOpen(row.id)}>
            Open
          </Button>
        </TableCell>
      </TableRow>
      {showQuickActions ? (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={9} className="border-t border-dashed py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Comment (required by the server)"
                className="h-8 w-64 text-xs"
                disabled={busy}
              />
              <Button size="sm" variant="outline" className="h-8 gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50" disabled={busy} onClick={() => decide("approve")}>
                <Check className="h-3.5 w-3.5" />
                Approve
              </Button>
              <Button size="sm" variant="outline" className="h-8 gap-1" disabled={busy} onClick={() => decide("return")}>
                <RotateCcw className="h-3.5 w-3.5" />
                Return
              </Button>
              {isSupervisorQueue ? (
                <Button size="sm" variant="outline" className="h-8 border-rose-300 text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => decide("reject")}>
                  Reject
                </Button>
              ) : null}
              {busy ? <span className="text-xs text-zinc-400">Saving…</span> : null}
              {ok ? <OkNote>{ok}</OkNote> : null}
              {error ? <span className="text-xs text-rose-600">{error}</span> : null}
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function QueueList({
  queue,
  month,
  user,
  refreshKey,
  onOpen,
  onChanged,
}: {
  queue: string;
  month: string;
  user: SessionUser;
  refreshKey: number;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const [result, setResult] = useState<{ key: string; data: ExpensesPage } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const requestKey = `${queue}|${month}|${refreshKey}|${reloadTick}`;
  const data = result && result.key === requestKey ? result.data : null;
  const visibleError = error && error.key === requestKey ? error.message : null;

  useEffect(() => {
    let cancelled = false;
    const key = requestKey;
    const p = new URLSearchParams({ queue, pageSize: "50", page: "1" });
    if (month) p.set("month", month);
    api<ExpensesPage>(`/api/expenses?${p.toString()}`)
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
  }, [queue, month, refreshKey, reloadTick, requestKey]);

  const localChanged = () => {
    setReloadTick((t) => t + 1);
    onChanged();
  };

  return (
    <div className="space-y-2">
      {visibleError ? <ErrorBanner message={visibleError} /> : null}
      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Internal ID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Project</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Evidence</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Description</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data === null ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-sm text-zinc-400">
                  Loading queue…
                </TableCell>
              </TableRow>
            ) : data.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-sm text-emerald-700">
                  Queue empty — nothing waiting here.
                </TableCell>
              </TableRow>
            ) : (
              data.rows.map((row) => (
                <QueueRow
                  key={row.id}
                  row={row}
                  queue={queue}
                  user={user}
                  onOpen={onOpen}
                  onChanged={localChanged}
                />
              ))
            )}
          </TableBody>
        </Table>
      </Card>
      {data ? <p className="text-xs text-zinc-400">{data.total} item{data.total === 1 ? "" : "s"} in queue</p> : null}
    </div>
  );
}

export default function ReviewQueues({
  user,
  refreshKey,
  onOpen,
  onChanged,
}: {
  user: SessionUser;
  refreshKey: number;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const [month, setMonth] = useState<string>(currentMonth());

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          Month
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />
        </label>
        <span className="text-xs text-zinc-400">Queues are filtered by transaction month.</span>
      </div>
      <Tabs defaultValue="pending_supervisor">
        <TabsList className="flex-wrap">
          {QUEUES.map((q) => (
            <TabsTrigger key={q} value={q}>
              {QUEUE_LABELS[q]}
            </TabsTrigger>
          ))}
        </TabsList>
        {QUEUES.map((q) => (
          <TabsContent key={q} value={q} className="mt-3">
            <QueueList queue={q} month={month} user={user} refreshKey={refreshKey} onOpen={onOpen} onChanged={onChanged} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
