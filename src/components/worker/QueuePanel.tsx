"use client";

/**
 * Sync queue panel. Everything shown here comes from the offline queue engine
 * (src/lib/offline.ts) via its change subscription. A queued item is NEVER
 * displayed as received/successful — only the engine's own statuses
 * (pending | uploading | synced | failed) are used.
 */
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Loader2,
  RefreshCw,
  WifiOff,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { retryFailed, syncQueue } from "@/lib/offline";
import type { QueuedSubmission, QueueStatus } from "@/lib/types";
import { formatDateTime, formatGHS } from "./shared";

const STATUS_META: Record<QueueStatus, { label: string; badge: string; icon: typeof Loader2; text: string }> = {
  uploading: { label: "Sending now", badge: "border-emerald-300 bg-emerald-50 text-emerald-800", icon: Loader2, text: "Contacting the server…" },
  pending: { label: "Waiting to sync", badge: "border-amber-300 bg-amber-50 text-amber-800", icon: CloudUpload, text: "Stored on this device" },
  failed: { label: "Failed", badge: "border-rose-300 bg-rose-50 text-rose-800", icon: XCircle, text: "Server rejected or error" },
  synced: { label: "Sent", badge: "border-emerald-300 bg-emerald-50 text-emerald-800", icon: CheckCircle2, text: "Confirmed received by server" },
};

function payloadText(r: QueuedSubmission): { description: string; amount: string; date: string } {
  const p = r.payload as { description?: string; amount?: string; transaction_date?: string };
  return {
    description: typeof p.description === "string" ? p.description : "(no description)",
    amount: typeof p.amount === "string" || typeof p.amount === "number" ? String(p.amount) : "0",
    date: typeof p.transaction_date === "string" ? p.transaction_date.slice(0, 10) : "",
  };
}

function QueueRow({ record }: { record: QueuedSubmission }) {
  const meta = STATUS_META[record.status];
  const Icon = meta.icon;
  const info = payloadText(record);
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-sm font-bold tracking-wide text-zinc-900">{record.internalId}</span>
        <Badge variant="outline" className={`text-[11px] font-medium ${meta.badge}`}>
          <Icon className={`mr-1 h-3 w-3 ${record.status === "uploading" ? "animate-spin" : ""}`} />
          {meta.label}
        </Badge>
      </div>
      <p className="mt-1.5 line-clamp-2 text-sm text-zinc-700">{info.description}</p>
      <p className="mt-1 text-xs text-zinc-500">
        {info.date} · <span className="font-medium text-zinc-700">{formatGHS(info.amount)}</span>
        {record.files.length ? ` · ${record.files.length} photo/document${record.files.length > 1 ? "s" : ""} kept on device` : ""}
      </p>
      <p className="mt-1 text-xs text-zinc-400">
        Saved {formatDateTime(record.createdAt)}
        {record.syncedAt ? ` · sent ${formatDateTime(record.syncedAt)}` : ""}
        {record.attempts > 0 && record.status !== "synced" ? ` · ${record.attempts} attempt${record.attempts > 1 ? "s" : ""}` : ""}
      </p>
      {record.status === "failed" && record.lastError ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{record.lastError}</span>
        </p>
      ) : null}
      {record.status === "synced" ? (
        <p className="mt-1.5 text-xs font-medium text-emerald-700">Received by the office — safe to dispose of the note.</p>
      ) : (
        <p className="mt-1.5 text-xs text-zinc-500">{meta.text} — NOT yet received by the office.</p>
      )}
    </div>
  );
}

export default function QueuePanel({ records, online }: { records: QueuedSubmission[]; online: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<"sync" | "retry" | null>(null);

  const groups: { status: QueueStatus; items: QueuedSubmission[] }[] = (["uploading", "pending", "failed", "synced"] as const)
    .map((status) => ({ status, items: records.filter((r) => r.status === status) }))
    .filter((g) => g.items.length > 0);

  const pendingCount = records.filter((r) => r.status === "pending" || r.status === "uploading").length;
  const failedCount = records.filter((r) => r.status === "failed").length;
  const syncedCount = records.filter((r) => r.status === "synced").length;

  const doSync = async () => {
    if (busy) return;
    setBusy("sync");
    try {
      const res = await syncQueue();
      toast({
        title: `Sync finished — ${res.synced} sent, ${res.failed} failed, ${res.pending} still waiting`,
        description: res.failed ? "Open the failed items below for the exact error." : undefined,
        variant: res.failed ? "destructive" : "default",
      });
    } catch (err) {
      toast({ title: "Sync could not run", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const doRetry = async () => {
    if (busy) return;
    setBusy("retry");
    try {
      await retryFailed();
      toast({ title: "Retrying failed submissions…", description: "Watch the list below for the outcome." });
    } catch (err) {
      toast({ title: "Retry could not start", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-zinc-900">Sync queue</p>
            <Badge variant="outline" className={online ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}>
              {online ? "Online" : "Offline"}
            </Badge>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2">
              <p className="text-lg font-bold text-amber-900">{pendingCount}</p>
              <p className="text-[11px] text-amber-800">waiting</p>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-2">
              <p className="text-lg font-bold text-rose-900">{failedCount}</p>
              <p className="text-[11px] text-rose-800">failed</p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-2">
              <p className="text-lg font-bold text-emerald-900">{syncedCount}</p>
              <p className="text-[11px] text-emerald-800">sent</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11 bg-emerald-700 hover:bg-emerald-800" disabled={busy || !online || pendingCount === 0} onClick={() => void doSync()}>
              {busy === "sync" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sync now
            </Button>
            <Button variant="outline" className="min-h-11" disabled={busy || failedCount === 0} onClick={() => void doRetry()}>
              {busy === "retry" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Retry failed
            </Button>
          </div>
          <p className="flex items-start gap-1.5 text-xs text-zinc-500">
            {online ? (
              <>
                <CloudUpload className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Queued items are sent automatically whenever the phone is online, the app is opened, or every 60 seconds.
              </>
            ) : (
              <>
                <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                You are offline. Records stay safely on this device and drain automatically when the network returns.
              </>
            )}
          </p>
        </CardContent>
      </Card>

      {records.length === 0 ? (
        <Card>
          <CardContent className="pt-6 text-sm text-zinc-500">
            Nothing queued. Purchases you submit while offline (or with “Save on device” switched on) appear here until they are sent.
          </CardContent>
        </Card>
      ) : (
        groups.map((g, gi) => (
          <div key={g.status} className="space-y-2">
            {gi > 0 ? <Separator /> : null}
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              {STATUS_META[g.status].label} · {g.items.length}
            </p>
            {g.items.map((r) => (
              <QueueRow key={r.localId} record={r} />
            ))}
          </div>
        ))
      )}
    </div>
  );
}
