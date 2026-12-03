"use client";

/**
 * Finance dashboard shell — top-level tabs, meta loading, role badge and the
 * shared expense detail dialog. QR-scan targets (?expense=EXP-...) auto-open
 * the matching transaction on mount.
 */

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Building2, ChartColumn, ClipboardCheck, FileSpreadsheet, ReceiptText } from "lucide-react";
import { api } from "@/lib/client-api";
import type { Meta, SessionUser } from "@/lib/types";
import DashboardTab from "./DashboardTab";
import ExpenseDetailDialog from "./ExpenseDetailDialog";
import LedgerTab from "./LedgerTab";
import ReviewQueues from "./ReviewQueues";
import SuppliersTab from "./SuppliersTab";
import ReportsTab from "./ReportsTab";
import { errMessage, ErrorBanner, ExpensesPage } from "./finance-shared";

const ROLE_BADGE_CLASS: Record<string, string> = {
  supervisor: "border-amber-200 bg-amber-50 text-amber-800",
  finance: "border-emerald-200 bg-emerald-50 text-emerald-700",
  accountant: "border-emerald-200 bg-emerald-50 text-emerald-700",
  admin: "border-zinc-900 bg-zinc-900 text-white",
};

export default function FinanceApp({ user, detailId }: { user: SessionUser; detailId: string | null }) {
  const [tab, setTab] = useState<string>("dashboard");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [openExpenseId, setOpenExpenseId] = useState<string | null>(null);
  const [detailNotice, setDetailNotice] = useState<string | null>(null);

  const refresh = () => setRefreshKey((k) => k + 1);

  // Reference data (projects / categories / suppliers) used by filters and forms.
  useEffect(() => {
    let cancelled = false;
    api<Meta>("/api/meta")
      .then((d) => {
        if (!cancelled) setMeta(d);
      })
      .catch((e: unknown) => {
        if (!cancelled) setMetaError(errMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // QR scan target: ?expense=EXP-... resolves to the matching transaction detail.
  useEffect(() => {
    if (!detailId) return;
    let cancelled = false;
    api<ExpensesPage>(`/api/expenses?q=${encodeURIComponent(detailId)}&pageSize=5`)
      .then((d) => {
        if (cancelled) return;
        const hit = d.rows.find((r) => r.internal_id === detailId);
        if (hit) {
          setOpenExpenseId(hit.id);
        } else {
          setDetailNotice(`No transaction found for QR target ${detailId}.`);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setDetailNotice(`Could not resolve QR target ${detailId}: ${errMessage(e)}`);
      });
    return () => {
      cancelled = true;
    };
  }, [detailId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold text-zinc-900">Finance dashboard</h2>
        <Badge variant="outline" className={`font-normal capitalize ${ROLE_BADGE_CLASS[user.role] ?? ""}`}>
          {user.role}
        </Badge>
        <span className="flex items-center gap-1 text-sm text-zinc-500">
          <Building2 className="h-3.5 w-3.5" />
          {user.company_name}
        </span>
        <span className="text-xs text-zinc-400">signed in as {user.name}</span>
      </div>

      {metaError ? <ErrorBanner message={`Reference data failed to load: ${metaError}`} /> : null}
      {detailNotice ? <ErrorBanner message={detailNotice} onDismiss={() => setDetailNotice(null)} /> : null}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="dashboard" className="gap-1.5">
            <ChartColumn className="h-3.5 w-3.5" />
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="ledger" className="gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Receipt ledger
          </TabsTrigger>
          <TabsTrigger value="queues" className="gap-1.5">
            <ClipboardCheck className="h-3.5 w-3.5" />
            Review queues
          </TabsTrigger>
          <TabsTrigger value="suppliers" className="gap-1.5">
            <Building2 className="h-3.5 w-3.5" />
            Suppliers
          </TabsTrigger>
          <TabsTrigger value="reports" className="gap-1.5">
            <ReceiptText className="h-3.5 w-3.5" />
            Reports
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="mt-4">
          <DashboardTab refreshKey={refreshKey} />
        </TabsContent>
        <TabsContent value="ledger" className="mt-4">
          <LedgerTab meta={meta} refreshKey={refreshKey} onOpen={setOpenExpenseId} />
        </TabsContent>
        <TabsContent value="queues" className="mt-4">
          <ReviewQueues user={user} refreshKey={refreshKey} onOpen={setOpenExpenseId} onChanged={refresh} />
        </TabsContent>
        <TabsContent value="suppliers" className="mt-4">
          <SuppliersTab user={user} />
        </TabsContent>
        <TabsContent value="reports" className="mt-4">
          <ReportsTab />
        </TabsContent>
      </Tabs>

      <ExpenseDetailDialog
        expenseId={openExpenseId}
        user={user}
        meta={meta}
        onClose={() => setOpenExpenseId(null)}
        onChanged={refresh}
      />
    </div>
  );
}
