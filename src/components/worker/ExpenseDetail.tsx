"use client";

/**
 * Expense detail for the worker: status timeline, documents (open via the
 * download route), returned-for-clarification reason from the audit trail and
 * the petty-cash voucher print button for no-receipt purchases.
 */
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  Printer,
  RefreshCw,
  Stamp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/client-api";
import type { AuditEvent, ExpenseRecord } from "@/lib/types";
import {
  EvidenceChip,
  PAYMENT_LABELS,
  StatusChip,
  auditActionText,
  auditComment,
  errorMessage,
  formatDate,
  formatDateTime,
  formatGHS,
  isAuthError,
  latestReturnReason,
  statusText,
} from "./shared";

const DOC_STATUS_CLASS: Record<string, string> = {
  unverified: "border-zinc-300 bg-zinc-50 text-zinc-700",
  verified: "border-emerald-300 bg-emerald-50 text-emerald-800",
  rejected: "border-rose-300 bg-rose-50 text-rose-800",
};

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <span className="shrink-0 text-xs text-zinc-500">{label}</span>
      <span className="text-right text-sm text-zinc-800">{value}</span>
    </div>
  );
}

export default function ExpenseDetail({
  expenseId,
  onBack,
  onAuthError,
}: {
  expenseId: string;
  onBack: () => void;
  onAuthError: () => void;
}) {
  const { toast } = useToast();
  const [expense, setExpense] = useState<ExpenseRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ expense: ExpenseRecord }>(`/api/expenses/${expenseId}`);
      setExpense(res.expense);
    } catch (err) {
      if (isAuthError(err)) {
        onAuthError();
        return;
      }
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [expenseId, onAuthError]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-3">
        <Button variant="ghost" className="min-h-11 -ml-2" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <Card>
          <CardContent className="space-y-3 pt-6">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        <Button variant="ghost" className="min-h-11 -ml-2" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <Card className="border-rose-300 bg-rose-50">
          <CardContent className="space-y-2 pt-6">
            <p className="text-sm font-medium text-rose-800">Could not load this submission</p>
            <p className="text-sm text-rose-700">{error}</p>
            <Button variant="outline" className="min-h-11 border-rose-300" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!expense) return null;

  const returned = latestReturnReason(expense.audit_history);
  const audit: AuditEvent[] = expense.audit_history ?? [];
  const docs = expense.documents ?? [];
  const suggestions = expense.ai_suggestions ?? [];

  return (
    <div className="space-y-4">
      <Button variant="ghost" className="min-h-11 -ml-2" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> Back to my submissions
      </Button>

      {/* Header */}
      <Card>
        <CardContent className="space-y-2 pt-6">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono text-lg font-bold tracking-wide text-zinc-900 select-all">{expense.internal_id}</span>
            <EvidenceChip type={expense.evidence_type} />
          </div>
          <p className="text-2xl font-bold text-zinc-900">{formatGHS(expense.amount)}</p>
          <p className="text-sm text-zinc-700">{expense.description}</p>
          <p className="text-xs text-zinc-500">
            {formatDate(expense.transaction_date)} · paid by {PAYMENT_LABELS[expense.payment_method] ?? expense.payment_method}
            {expense.payment_reference ? ` · ref ${expense.payment_reference}` : ""}
          </p>
          {expense.voided ? (
            <p className="mt-2 flex items-start gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>This record is VOID{expense.void_reason ? `: ${expense.void_reason}` : ""}.</span>
            </p>
          ) : null}
          {expense.evidence_type === "no_receipt" ? (
            <Button
              className="min-h-11 w-full bg-zinc-900 hover:bg-zinc-800"
              onClick={() => window.open(`/api/expenses/${expense.id}/print/voucher`, "_blank")}
            >
              <Printer className="h-4 w-4" /> Print petty cash voucher
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {/* Returned for clarification */}
      {returned ? (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="pt-6">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <AlertTriangle className="h-4 w-4" /> Returned for clarification
            </p>
            <p className="mt-1.5 text-sm text-amber-900">“{returned.comment}”</p>
            <p className="mt-1 text-xs text-amber-800">
              {returned.stage} · {returned.actor ?? "Reviewer"} · {formatDateTime(returned.at)}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {/* Status timeline */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-sm font-semibold text-zinc-900">Status</p>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="text-sm text-zinc-700">Submitted by you</span>
              <span className="ml-auto text-xs text-zinc-400">{formatDateTime(expense.created_at)}</span>
            </div>
            <div className="flex items-center gap-2">
              <Stamp className="h-4 w-4 shrink-0 text-zinc-400" />
              <span className="text-sm text-zinc-700">Supervisor check</span>
              <span className="ml-auto">
                <StatusChip value={expense.operational_status} />
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Stamp className="h-4 w-4 shrink-0 text-zinc-400" />
              <span className="text-sm text-zinc-700">Finance check</span>
              <span className="ml-auto">
                <StatusChip value={expense.finance_status} />
              </span>
            </div>
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
              <span className="text-sm text-zinc-700">Original document</span>
              <span className="ml-auto">
                <StatusChip value={expense.physical_status} />
              </span>
            </div>
          </div>
          <Separator />
          <div className="text-xs text-zinc-500">
            Tax: {statusText(expense.tax_status)} · Income tax: {statusText(expense.income_tax_status)}
            {expense.filing_location ? ` · Filed: ${expense.filing_location}` : ""}
          </div>
        </CardContent>
      </Card>

      {/* Purchase details */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm font-semibold text-zinc-900">Purchase details</p>
          <div className="mt-2 divide-y divide-zinc-100">
            <DetailRow
              label="Project"
              value={expense.project_code ? `${expense.project_code} — ${expense.project_name ?? ""}` : null}
            />
            <DetailRow label="Category" value={expense.category_name ? `${expense.category_name}${expense.account_code ? ` (${expense.account_code})` : ""}` : null} />
            <DetailRow
              label="Supplier"
              value={
                expense.supplier_display
                  ? `${expense.supplier_display}${expense.supplier_vat_status ? ` · ${expense.supplier_vat_status.replaceAll("_", " ")}` : ""}`
                  : null
              }
            />
            <DetailRow label="Supplier phone" value={expense.supplier_phone} />
            <DetailRow label="Bought from" value={expense.supplier_location} />
            <DetailRow
              label="Quantity"
              value={
                expense.quantity && Number(expense.quantity) > 0
                  ? `${Number(expense.quantity)} ${expense.unit ?? ""}${expense.unit_price ? ` × ${formatGHS(expense.unit_price)}` : ""}`
                  : null
              }
            />
            <DetailRow label="Supplier invoice no." value={expense.supplier_invoice_number} />
            <DetailRow label="Supplier receipt no." value={expense.supplier_receipt_number} />
            <DetailRow label="No-receipt reason" value={expense.no_receipt_reason} />
            <DetailRow label="Clarification" value={expense.clarification} />
          </div>
        </CardContent>
      </Card>

      {/* Documents */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm font-semibold text-zinc-900">Documents ({docs.length})</p>
          {docs.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">No documents attached to this submission.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {docs.map((d) => (
                <div key={d.id} className="rounded-lg border border-zinc-200 bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-800">{d.original_filename ?? "(document)"}</p>
                      <p className="text-xs text-zinc-500">
                        {d.doc_type.replaceAll("_", " ")} · {d.origin.replaceAll("_", " ")}
                        {d.size_bytes ? ` · ${Math.max(1, Math.round(d.size_bytes / 1024))} KB` : ""}
                      </p>
                    </div>
                    <Badge variant="outline" className={`shrink-0 text-[11px] ${DOC_STATUS_CLASS[d.verification_status] ?? DOC_STATUS_CLASS.unverified}`}>
                      {d.verification_status}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-xs text-zinc-400">
                      <Clock className="h-3 w-3" /> {formatDateTime(d.uploaded_at)}
                    </span>
                    <a
                      href={`/api/documents/${d.id}/download`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open
                    </a>
                  </div>
                  {d.comments ? <p className="mt-1.5 text-xs text-zinc-500">Note: {d.comments}</p> : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Review history */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm font-semibold text-zinc-900">Review history</p>
          {audit.length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">No audit events yet.</p>
          ) : (
            <div className="mt-2 space-y-2.5">
              {audit.map((h) => {
                const comment = auditComment(h.details);
                return (
                  <div key={h.id} className="flex items-start gap-2.5">
                    <History className="mt-1 h-3.5 w-3.5 shrink-0 text-zinc-300" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-zinc-800">{auditActionText(h.action)}</p>
                      <p className="text-xs text-zinc-500">
                        {formatDateTime(h.at)}
                        {h.actor_name ? ` · ${h.actor_name}${h.actor_role ? ` (${h.actor_role})` : ""}` : ""}
                      </p>
                      {comment ? <p className="mt-0.5 rounded-md bg-zinc-50 px-2 py-1 text-xs text-zinc-600">“{comment}”</p> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* AI checks (informational) */}
      {suggestions.length ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm font-semibold text-zinc-900">System checks</p>
            <div className="mt-2 space-y-2">
              {suggestions.map((s) => (
                <div key={s.id} className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{s.kind.replaceAll("_", " ")}</p>
                  {s.note ? <p className="mt-1 text-sm text-zinc-700">{s.note}</p> : null}
                  {s.confidence !== null ? (
                    <p className="mt-1 text-xs text-zinc-400">confidence {Math.round(s.confidence * 100)}%</p>
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
