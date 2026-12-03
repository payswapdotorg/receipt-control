"use client";

/**
 * Worker PWA shell — mobile-first.
 *
 * - Bottom nav: New purchase | My submissions | Sync queue
 * - Connection pill + queue badge (real counts from the offline engine)
 * - wireGlobalSync() is armed once on mount; the queue drains automatically
 *   when the device comes back online.
 * - detailId (QR target, e.g. ?expense=EXP-2026-…) resolves the internal ID
 *   against the worker's own submissions and opens that detail view on mount.
 * - 401 anywhere => "Session expired, please sign in again" + reload.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CloudUpload,
  ClipboardList,
  Loader2,
  PlusCircle,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/client-api";
import { onQueueChange, wireGlobalSync } from "@/lib/offline";
import type { ExpenseRecord, Meta, QueuedSubmission, SessionUser } from "@/lib/types";
import ExpenseDetail from "./ExpenseDetail";
import MySubmissions from "./MySubmissions";
import NewPurchase from "./NewPurchase";
import QueuePanel from "./QueuePanel";
import { errorMessage, isAuthError } from "./shared";

type Tab = "new" | "mine" | "queue";

function SessionExpired({ onReload }: { onReload: () => void }) {
  return (
    <Card className="border-rose-300 bg-rose-50">
      <CardContent className="space-y-3 pt-6 text-center">
        <p className="text-sm font-semibold text-rose-900">Session expired, please sign in again</p>
        <p className="text-sm text-rose-800">Your secure connection to the office has ended. Records saved offline are still on this device.</p>
        <Button className="min-h-11 bg-rose-700 hover:bg-rose-800" onClick={onReload}>
          Sign in again
        </Button>
      </CardContent>
    </Card>
  );
}

export default function WorkerApp({ user, detailId }: { user: SessionUser; detailId: string | null }) {
  const [tab, setTab] = useState<Tab>("new");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [online, setOnline] = useState(true);
  const [records, setRecords] = useState<QueuedSubmission[]>([]);
  const [expired, setExpired] = useState(false);
  const [openDetailId, setOpenDetailId] = useState<string | null>(null);
  const [qrRow, setQrRow] = useState<ExpenseRecord | null>(null);
  const [qrError, setQrError] = useState<"notfound" | "error" | null>(null);
  const [qrLoading, setQrLoading] = useState(Boolean(detailId));
  const [mineRefresh, setMineRefresh] = useState(0);
  const detailIdRef = useRef(detailId);

  const onAuthError = useCallback(() => setExpired(true), []);

  /* Queue engine: single global wiring + one subscription for this tree. */
  useEffect(() => {
    wireGlobalSync();
    const unsub = onQueueChange(setRecords);
    const updateOnline = () => setOnline(navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      unsub();
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  /* Meta for the New Purchase form. */
  const loadMeta = useCallback(async () => {
    setMetaLoading(true);
    setMetaError(null);
    try {
      const res = await api<Meta>("/api/meta");
      setMeta(res);
    } catch (err) {
      if (isAuthError(err)) {
        setExpired(true);
        return;
      }
      setMetaError(errorMessage(err));
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  /* QR scan target: resolve internal ID -> own row -> open detail on mount. */
  useEffect(() => {
    const target = detailIdRef.current;
    if (!target) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api<{ rows: ExpenseRecord[] }>(`/api/expenses?mine=1&pageSize=50&q=${encodeURIComponent(target)}`);
        if (cancelled) return;
        const row = res.rows.find((r) => r.internal_id === target);
        if (row) setQrRow(row);
        else setQrError("notfound");
      } catch (err) {
        if (cancelled) return;
        if (isAuthError(err)) setExpired(true);
        else setQrError("error");
      } finally {
        if (!cancelled) setQrLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const queueAttention = records.filter((r) => r.status === "pending" || r.status === "uploading" || r.status === "failed").length;

  const backFromDetail = () => {
    setOpenDetailId(null);
    setQrRow(null);
    setTab("mine");
    setMineRefresh((n) => n + 1); // refresh the list so fresh statuses show
  };

  const detailIdToOpen = qrRow?.id ?? openDetailId;

  if (expired) {
    return (
      <div className="mx-auto max-w-2xl">
        <SessionExpired onReload={() => window.location.reload()} />
      </div>
    );
  }

  /* Detail view (list tap or QR scan) replaces the tabbed shell. */
  if (detailIdToOpen || qrLoading || qrError) {
    return (
      <div className="mx-auto max-w-2xl pb-10">
        {qrLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Looking up {detailIdRef.current}…
          </div>
        ) : null}
        {qrError === "notfound" ? (
          <Card>
            <CardContent className="space-y-3 pt-6">
              <p className="text-sm font-semibold text-zinc-900">No submission found for {detailIdRef.current}</p>
              <p className="text-sm text-zinc-500">
                This code does not match any purchase you submitted. Check the QR code or type it under My submissions → Refresh.
              </p>
              <Button className="min-h-11 bg-emerald-700 hover:bg-emerald-800" onClick={() => setQrError(null)}>
                <PlusCircle className="h-4 w-4" /> Record a new purchase
              </Button>
            </CardContent>
          </Card>
        ) : null}
        {qrError === "error" ? (
          <Card className="border-rose-300 bg-rose-50">
            <CardContent className="space-y-3 pt-6">
              <p className="text-sm font-semibold text-rose-800">Could not look up {detailIdRef.current}</p>
              <Button variant="outline" className="min-h-11 border-rose-300" onClick={() => window.location.reload()}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            </CardContent>
          </Card>
        ) : null}
        {detailIdToOpen ? (
          <>
            <Button variant="ghost" className="min-h-11 -ml-2" onClick={backFromDetail}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <ExpenseDetail expenseId={detailIdToOpen} onBack={backFromDetail} onAuthError={onAuthError} />
          </>
        ) : null}
      </div>
    );
  }

  const navItems: { key: Tab; label: string; icon: typeof PlusCircle; badge?: number }[] = [
    { key: "new", label: "New purchase", icon: PlusCircle },
    { key: "mine", label: "My submissions", icon: ClipboardList },
    { key: "queue", label: "Sync queue", icon: CloudUpload, badge: queueAttention },
  ];

  return (
    <div className="relative">
      <div className="mx-auto max-w-2xl pb-28">
        {/* Connection + device-queue strip */}
        <div className="flex items-center justify-between gap-2 pb-3">
          <Badge
            variant="outline"
            className={`min-h-8 px-3 text-xs font-medium ${online ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}
          >
            {online ? <Wifi className="mr-1.5 h-3.5 w-3.5" /> : <WifiOff className="mr-1.5 h-3.5 w-3.5" />}
            {online ? "Online" : "Offline — saves on device"}
          </Badge>
          {queueAttention > 0 ? (
            <button
              type="button"
              onClick={() => setTab("queue")}
              className="min-h-8 rounded-full border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              {queueAttention} on device — open queue
            </button>
          ) : (
            <span className="text-xs text-zinc-400">{user.name}</span>
          )}
        </div>

        {tab === "new" ? (
          metaLoading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((i) => (
                <Card key={i}>
                  <CardContent className="space-y-3 pt-6">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-11 w-full" />
                    <Skeleton className="h-11 w-2/3" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : metaError ? (
            <Card className="border-rose-300 bg-rose-50">
              <CardContent className="space-y-3 pt-6">
                <p className="text-sm font-semibold text-rose-800">Could not load company data</p>
                <p className="text-sm text-rose-700">{metaError}</p>
                <Button variant="outline" className="min-h-11 border-rose-300" onClick={() => void loadMeta()}>
                  <RefreshCw className="h-4 w-4" /> Try again
                </Button>
                <p className="text-xs text-zinc-500">
                  Offline? You can still queue purchases — but the project list needs one successful connection.
                </p>
              </CardContent>
            </Card>
          ) : meta ? (
            <NewPurchase meta={meta} online={online} onAuthError={onAuthError} onOpenQueue={() => setTab("queue")} />
          ) : null
        ) : null}

        {tab === "mine" ? (
          <MySubmissions onAuthError={onAuthError} onOpen={(id) => setOpenDetailId(id)} refreshSignal={mineRefresh} />
        ) : null}

        {tab === "queue" ? <QueuePanel records={records} online={online} /> : null}
      </div>

      {/* Bottom navigation — fixed, large touch targets */}
      <nav
        aria-label="Worker sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-medium ${
                  active ? "bg-emerald-50 text-emerald-800" : "text-zinc-500 hover:bg-zinc-50"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
                {item.badge ? (
                  <span className="absolute right-1/2 top-1.5 translate-x-5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {item.badge}
                  </span>
                ) : null}
                {active ? <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-emerald-600" /> : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
