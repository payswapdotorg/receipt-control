"use client";

/** Shared expense detail dialog — full record, documents, audit trail, AI provenance and role-gated actions. */

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertTriangle,
  ChevronDown,
  Download,
  ExternalLink,
  Flag,
  Loader2,
  Printer,
} from "lucide-react";
import { api } from "@/lib/client-api";
import type {
  AiSuggestion,
  AuditEvent,
  DocumentRecord,
  ExpenseRecord,
  Meta,
  SessionUser,
} from "@/lib/types";
import PhysicalTrackingForm from "./PhysicalTrackingForm";
import TaxAssessmentForm from "./TaxAssessmentForm";
import {
  Dash,
  DocStatusChip,
  downloadBlob,
  errMessage,
  ErrorBanner,
  EvidenceChip,
  expenseAction,
  fetchBlob,
  Field,
  FINANCE_LABELS,
  formatDateTime,
  formatGhs,
  INCOME_TAX_LABELS,
  JsonBlock,
  OkNote,
  OPERATIONAL_LABELS,
  PAYMENT_LABELS,
  PHYSICAL_LABELS,
  StatusChip,
  SUPPLIER_TYPE_LABELS,
  TAX_LABELS,
  VAT_STATUS_LABELS,
} from "./finance-shared";

type DetailResponse = { expense: ExpenseRecord };

/* --------------------------------------------------------- verify forms */

function VerifyForm({
  expenseId,
  action,
  title,
  onSaved,
}: {
  expenseId: string;
  action: "verify_operational" | "verify_finance";
  title: string;
  onSaved: () => void;
}) {
  const [decision, setDecision] = useState<string>("approve");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async () => {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await expenseAction(expenseId, { action, decision, comment: comment.trim() });
      setSaved(true);
      setComment("");
      onSaved();
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">{title}</div>
      <div className="space-y-1">
        <Label className="text-xs">Decision</Label>
        <Select value={decision} onValueChange={setDecision}>
          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="approve">Approve</SelectItem>
            <SelectItem value="return">Return to worker</SelectItem>
            <SelectItem value="reject">Reject</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`verify-comment-${action}-${expenseId}`}>Comment (required)</Label>
        <Textarea
          id={`verify-comment-${action}-${expenseId}`}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          placeholder="Visible to the worker and retained in the audit trail"
        />
      </div>
      {error ? <ErrorBanner message={error} /> : null}
      {saved ? <OkNote>Decision recorded.</OkNote> : null}
      <Button onClick={submit} disabled={busy} size="sm" className="gap-1.5">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        Submit decision
      </Button>
    </div>
  );
}

/* ------------------------------------------------------ flag exception */

function FlagExceptionForm({ expenseId, onSaved }: { expenseId: string; onSaved: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async () => {
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      await expenseAction(expenseId, { action: "flag_exception", note: note.trim() });
      setSaved(true);
      setNote("");
      onSaved();
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Flag exception</div>
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="Describe the exception for the accountant / admin"
      />
      {error ? <ErrorBanner message={error} /> : null}
      {saved ? <OkNote>Exception flagged.</OkNote> : null}
      <Button
        onClick={submit}
        disabled={busy}
        size="sm"
        variant="outline"
        className="gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Flag className="h-3.5 w-3.5" />}
        Flag as exception
      </Button>
    </div>
  );
}

/* ---------------------------------------------------------------- void */

function VoidForm({ expenseId, onSaved }: { expenseId: string; onSaved: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await expenseAction(expenseId, { action: "void", reason: reason.trim() });
      setReason("");
      onSaved();
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Void transaction</div>
      <Textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        placeholder="Reason for voiding — kept with the record forever"
      />
      {error ? <ErrorBanner message={error} /> : null}
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50"
            disabled={!reason.trim()}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Void transaction
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void this transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              Records are never deleted; the transaction will be marked void with your reason.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={submit}
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={busy}
            >
              {busy ? "Voiding…" : "Void transaction"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ----------------------------------------------------------- amendment */

function AmendmentForm({
  expense,
  meta,
  onSaved,
}: {
  expense: ExpenseRecord;
  meta: Meta | null;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState(expense.description);
  const [amount, setAmount] = useState(expense.amount);
  const [quantity, setQuantity] = useState(expense.quantity);
  const [unit, setUnit] = useState(expense.unit);
  const [unitPrice, setUnitPrice] = useState(expense.unit_price ?? "");
  const [projectId, setProjectId] = useState(expense.project_id ?? "none");
  const [categoryId, setCategoryId] = useState(expense.category_id ?? "none");
  const [clarification, setClarification] = useState(expense.clarification ?? "");
  const [supplierName, setSupplierName] = useState(expense.supplier_name ?? "");
  const [supplierPhone, setSupplierPhone] = useState(expense.supplier_phone ?? "");
  const [supplierLocation, setSupplierLocation] = useState(expense.supplier_location ?? "");
  const [transactionDate, setTransactionDate] = useState(expense.transaction_date.slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async () => {
    setError(null);
    setSaved(false);
    if (!reason.trim()) {
      setError("An amendment reason is required.");
      return;
    }
    const body: Record<string, unknown> = { amendment_reason: reason.trim() };
    if (description.trim() && description !== expense.description) body.description = description.trim();
    if (amount.trim() && amount !== expense.amount) body.amount = amount.trim();
    if (quantity.trim() && quantity !== expense.quantity) body.quantity = quantity.trim();
    if (unit.trim() && unit !== expense.unit) body.unit = unit.trim();
    if (unitPrice.trim() && unitPrice !== (expense.unit_price ?? "")) body.unit_price = unitPrice.trim();
    if (projectId !== (expense.project_id ?? "none")) body.project_id = projectId === "none" ? null : projectId;
    if (categoryId !== (expense.category_id ?? "none")) body.category_id = categoryId === "none" ? null : categoryId;
    if (clarification.trim() !== (expense.clarification ?? "")) body.clarification = clarification.trim() || null;
    if (supplierName.trim() && supplierName !== (expense.supplier_name ?? "")) body.supplier_name = supplierName.trim();
    if (supplierPhone.trim() !== (expense.supplier_phone ?? "")) body.supplier_phone = supplierPhone.trim() || null;
    if (supplierLocation.trim() !== (expense.supplier_location ?? "")) body.supplier_location = supplierLocation.trim() || null;
    if (transactionDate && transactionDate !== expense.transaction_date.slice(0, 10)) body.transaction_date = transactionDate;

    setBusy(true);
    try {
      await api(`/api/expenses/${expense.id}`, { method: "PATCH", body: JSON.stringify(body) });
      setSaved(true);
      setReason("");
      onSaved();
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border border-zinc-200 bg-white">
      <CollapsibleTrigger className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 hover:bg-zinc-50">
        Amend record (audited with reason)
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t border-zinc-100 px-3 py-3">
        <div className="space-y-1">
          <Label className="text-xs" htmlFor="amend-reason">Amendment reason (required)</Label>
          <Input
            id="amend-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. worker mistyped bag count"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs" htmlFor="amend-desc">Description</Label>
            <Input id="amend-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-amount">Amount (GHS)</Label>
            <Input id="amend-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-qty">Quantity</Label>
            <Input id="amend-qty" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-unit">Unit</Label>
            <Input id="amend-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-unit-price">Unit price (GHS)</Label>
            <Input
              id="amend-unit-price"
              inputMode="decimal"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Project</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">(uncategorized)</SelectItem>
                {(meta?.projects ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.code} — {p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Category</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">(uncategorized)</SelectItem>
                {(meta?.categories ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.code} — {c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-supplier">Supplier name</Label>
            <Input id="amend-supplier" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-supplier-phone">Supplier phone</Label>
            <Input
              id="amend-supplier-phone"
              value={supplierPhone}
              onChange={(e) => setSupplierPhone(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-supplier-loc">Supplier location</Label>
            <Input
              id="amend-supplier-loc"
              value={supplierLocation}
              onChange={(e) => setSupplierLocation(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="amend-date">Transaction date</Label>
            <Input id="amend-date" type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs" htmlFor="amend-clarification">Clarification</Label>
            <Textarea
              id="amend-clarification"
              value={clarification}
              onChange={(e) => setClarification(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        {error ? <ErrorBanner message={error} /> : null}
        {saved ? <OkNote>Amendment recorded.</OkNote> : null}
        <Button onClick={submit} disabled={busy} size="sm" className="gap-1.5">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          Save amendment
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}

/* --------------------------------------------------------- sub-sections */

function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">{children}</div>;
}

function DocumentDownloadButton({ doc }: { doc: DocumentRecord }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setError(null);
    setBusy(true);
    try {
      const blob = await fetchBlob(`/api/documents/${doc.id}/download`);
      downloadBlob(blob, doc.original_filename ?? `document-${doc.id}`);
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" size="sm" className="gap-1" onClick={download} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        Download
      </Button>
      {error ? <span className="max-w-[220px] text-right text-[11px] text-rose-600">{error}</span> : null}
    </div>
  );
}

function DocumentsList({ documents }: { documents: DocumentRecord[] }) {
  if (documents.length === 0) {
    return <p className="text-sm text-zinc-400">No documents attached.</p>;
  }
  return (
    <div className="space-y-2">
      {documents.map((doc) => (
        <div key={doc.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-zinc-200 px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-zinc-800">
              {doc.original_filename ?? `document-${doc.id}`}
            </div>
            <div className="text-[11px] text-zinc-500">
              {doc.doc_type} · {doc.mime_type ?? "unknown type"} ·{" "}
              {doc.size_bytes ? `${(doc.size_bytes / 1024).toFixed(0)} KB` : "size unknown"} · sha256{" "}
              <span className="font-mono">{doc.sha256.slice(0, 12)}…</span> · uploaded {formatDateTime(doc.uploaded_at)}
            </div>
          </div>
          <DocStatusChip value={doc.verification_status} />
          <DocumentDownloadButton doc={doc} />
        </div>
      ))}
    </div>
  );
}

function AuditTimeline({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) return <p className="text-sm text-zinc-400">No audit events recorded.</p>;
  const ordered = [...events].sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <ol className="space-y-3 border-l border-zinc-200 pl-4">
      {ordered.map((ev) => {
        const comment = typeof ev.details?.comment === "string" ? (ev.details.comment as string) : null;
        const decision = typeof ev.details?.decision === "string" ? (ev.details.decision as string) : null;
        return (
          <li key={ev.id} className="relative">
            <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-zinc-300 bg-white" />
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-mono text-xs font-semibold text-zinc-700">{ev.action}</span>
              {decision ? <StatusChip value={decision} /> : null}
              <span className="text-[11px] text-zinc-400">{formatDateTime(ev.at)}</span>
            </div>
            <div className="text-xs text-zinc-500">
              {ev.actor_name ?? "system"}
              {ev.actor_role ? ` · ${ev.actor_role}` : ""}
            </div>
            {comment ? (
              <div className="mt-0.5 rounded bg-zinc-50 px-2 py-1 text-xs text-zinc-600">“{comment}”</div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function AiSuggestions({ suggestions }: { suggestions: AiSuggestion[] }) {
  if (suggestions.length === 0) return null;
  return (
    <div className="space-y-3">
      <Separator />
      <div>
        <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">AI suggestions</div>
        <p className="mt-1 text-[11px] italic text-zinc-500">
          AI suggestion with provenance — never authoritative. Verify against the attached documents before acting.
        </p>
      </div>
      {suggestions.map((s) => (
        <div key={s.id} className="rounded-md border border-zinc-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="bg-zinc-50 font-mono text-[11px] font-normal text-zinc-600">
              {s.kind}
            </Badge>
            {s.confidence !== null && s.confidence !== undefined ? (
              <span className="text-xs text-zinc-500">confidence {(s.confidence * 100).toFixed(0)}%</span>
            ) : null}
            {s.model ? <span className="text-xs text-zinc-400">model: {s.model}</span> : null}
            <span className="ml-auto text-[11px] text-zinc-400">{formatDateTime(s.created_at)}</span>
          </div>
          {s.note ? <p className="mt-1 text-xs text-zinc-600">{s.note}</p> : null}
          <JsonBlock value={s.payload} />
        </div>
      ))}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <SectionTitle>{title}</SectionTitle>
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{children}</div>
    </div>
  );
}

/* --------------------------------------------------------------- dialog */

export default function ExpenseDetailDialog({
  expenseId,
  user,
  meta,
  onClose,
  onChanged,
}: {
  expenseId: string | null;
  user: SessionUser;
  meta: Meta | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [expense, setExpense] = useState<{ key: string; data: ExpenseRecord } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!expenseId) return;
    let cancelled = false;
    const key = `${expenseId}#${reloadTick}`;
    api<DetailResponse>(`/api/expenses/${expenseId}`)
      .then((d) => {
        if (!cancelled) {
          setExpense({ key, data: d.expense });
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError({ key, message: errMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [expenseId, reloadTick]);

  const visible = expense && expense.data.id === expenseId ? expense.data : null;
  const visibleError = error && error.key === `${expenseId}#${reloadTick}` ? error.message : null;

  const refresh = () => {
    setReloadTick((t) => t + 1);
    onChanged();
  };

  const isSupervisor = user.role === "supervisor" || user.role === "admin";
  const isFinance = user.role === "finance" || user.role === "admin";
  const isAccountant = user.role === "accountant" || user.role === "admin";
  const isAdmin = user.role === "admin";

  const printVoucher = () => {
    if (visible) window.open(`/api/expenses/${visible.id}/print/voucher`, "_blank");
  };
  const printCoverSheet = () => {
    if (visible) window.open(`/api/expenses/${visible.id}/print/cover-sheet`, "_blank");
  };

  return (
    <Dialog open={expenseId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 font-mono text-base">
            {visible?.internal_id ?? "Transaction detail"}
            {visible?.voided ? (
              <Badge variant="outline" className="border-rose-300 bg-rose-50 text-rose-700">VOID</Badge>
            ) : null}
          </DialogTitle>
          {visible ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              <EvidenceChip value={visible.evidence_type} />
              <StatusChip value={visible.operational_status} map={OPERATIONAL_LABELS} />
              <StatusChip value={visible.finance_status} map={FINANCE_LABELS} />
              <StatusChip value={visible.tax_status} map={TAX_LABELS} />
              <StatusChip value={visible.physical_status} map={PHYSICAL_LABELS} />
            </div>
          ) : null}
        </DialogHeader>

        {!visible && visibleError ? (
          <ErrorBanner message={visibleError} />
        ) : !visible ? (
          <div className="animate-pulse py-10 text-center text-sm text-zinc-400">Loading transaction…</div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* ------------------------------------------------ left: record */}
            <div className="min-w-0 space-y-5">
              <Group title="Transaction">
                <Field label="Date">{visible.transaction_date.slice(0, 10)}</Field>
                <Field label="Amount">{formatGhs(visible.amount)}</Field>
                <div className="sm:col-span-2">
                  <Field label="Description">{visible.description}</Field>
                </div>
                <Field label="Quantity × unit × unit price">
                  {visible.quantity} {visible.unit}
                  {visible.unit_price ? ` × ${formatGhs(visible.unit_price)}` : ""}
                </Field>
                <Field label="Project">
                  {visible.project_code ? `${visible.project_code} — ${visible.project_name}` : <Dash />}
                </Field>
                <Field label="Category">
                  {visible.category_code
                    ? `${visible.category_code} — ${visible.category_name}${visible.account_code ? ` (${visible.account_code})` : ""}`
                    : <Dash />}
                </Field>
                <Field label="Recorded by">{visible.worker_name ?? <Dash />}</Field>
                {visible.clarification ? (
                  <div className="sm:col-span-2">
                    <Field label="Clarification">{visible.clarification}</Field>
                  </div>
                ) : null}
                {visible.no_receipt_reason ? (
                  <div className="sm:col-span-2">
                    <Field label="No-receipt reason">{visible.no_receipt_reason}</Field>
                  </div>
                ) : null}
                <Field label="Created">{formatDateTime(visible.created_at)}</Field>
                <Field label="Last updated">{formatDateTime(visible.updated_at)}</Field>
              </Group>

              <Separator />

              <Group title="Supplier">
                <Field label="Supplier">{visible.supplier_display ?? visible.supplier_name ?? <Dash />}</Field>
                <Field label="VAT status">
                  <StatusChip value={visible.supplier_vat_status} map={VAT_STATUS_LABELS} />
                </Field>
                <Field label="Type">
                  <StatusChip value={visible.supplier_type ?? undefined} map={SUPPLIER_TYPE_LABELS} />
                </Field>
                <Field label="Phone">
                  {visible.supplier_phone ?? <Dash />}
                </Field>
                <Field label="Invoice no.">{visible.supplier_invoice_number ?? <Dash />}</Field>
                <Field label="Receipt no.">{visible.supplier_receipt_number ?? <Dash />}</Field>
              </Group>

              <Separator />

              <Group title="Payment &amp; evidence">
                <Field label="Payment method">
                  <StatusChip value={visible.payment_method} map={PAYMENT_LABELS} />
                </Field>
                <Field label="Payment reference">{visible.payment_reference ?? <Dash />}</Field>
                <Field label="Evidence classification">
                  <EvidenceChip value={visible.evidence_type} />
                </Field>
                <Field label="Goods received">{visible.goods_received ? "Yes" : "No"}</Field>
                <Field label="Supplier acknowledged">{visible.supplier_ack ? "Yes" : "No"}</Field>
                <Field label="Legal hold">{visible.legal_hold ? "Yes" : "No"}</Field>
              </Group>

              <Separator />

              <Group title="VAT fields">
                <Field label="VAT invoice number">{visible.vat_invoice_number ?? <Dash />}</Field>
                <Field label="VAT invoice date">
                  {visible.vat_invoice_date ? visible.vat_invoice_date.slice(0, 10) : <Dash />}
                </Field>
                <Field label="VAT taxable amount">
                  {visible.vat_taxable_amount ? formatGhs(visible.vat_taxable_amount) : <Dash />}
                </Field>
                <Field label="VAT amount">{visible.vat_amount ? formatGhs(visible.vat_amount) : <Dash />}</Field>
              </Group>

              <Separator />

              <Group title="Statuses &amp; filing">
                <Field label="Operational"><StatusChip value={visible.operational_status} map={OPERATIONAL_LABELS} /></Field>
                <Field label="Finance"><StatusChip value={visible.finance_status} map={FINANCE_LABELS} /></Field>
                <Field label="Tax"><StatusChip value={visible.tax_status} map={TAX_LABELS} /></Field>
                <Field label="Income tax"><StatusChip value={visible.income_tax_status} map={INCOME_TAX_LABELS} /></Field>
                <Field label="Physical"><StatusChip value={visible.physical_status} map={PHYSICAL_LABELS} /></Field>
                <Field label="Filing location">{visible.filing_location ?? <Dash />}</Field>
                {visible.voided ? (
                  <div className="sm:col-span-2">
                    <Field label="Void reason">{visible.void_reason ?? <Dash />}</Field>
                  </div>
                ) : null}
              </Group>

              <Separator />

              <div className="space-y-2">
                <SectionTitle>Documents ({visible.documents?.length ?? 0})</SectionTitle>
                <DocumentsList documents={visible.documents ?? []} />
              </div>

              <Separator />

              <div className="space-y-3">
                <SectionTitle>Audit history</SectionTitle>
                <AuditTimeline events={visible.audit_history ?? []} />
              </div>

              <AiSuggestions suggestions={visible.ai_suggestions ?? []} />
            </div>

            {/* ------------------------------------------- right: action panel */}
            <div className="space-y-5 self-start rounded-md border border-zinc-200 bg-zinc-50/60 p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Actions — {user.role}
              </div>

              {isSupervisor ? (
                <VerifyForm
                  expenseId={visible.id}
                  action="verify_operational"
                  title="Operational verification"
                  onSaved={refresh}
                />
              ) : null}

              {isFinance ? (
                <VerifyForm
                  expenseId={visible.id}
                  action="verify_finance"
                  title="Finance verification"
                  onSaved={refresh}
                />
              ) : null}

              {isFinance ? (
                <PhysicalTrackingForm
                  key={`phys-${visible.id}:${visible.updated_at}`}
                  expense={visible}
                  onSaved={refresh}
                />
              ) : null}

              {isAccountant ? (
                <TaxAssessmentForm
                  key={`tax-${visible.id}:${visible.updated_at}`}
                  expense={visible}
                  onSaved={refresh}
                />
              ) : null}

              {isFinance || isAccountant ? <FlagExceptionForm expenseId={visible.id} onSaved={refresh} /> : null}

              {isAdmin ? <VoidForm expenseId={visible.id} onSaved={refresh} /> : null}

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Print</div>
                <div className="flex flex-wrap gap-2">
                  {visible.evidence_type === "no_receipt" ? (
                    <Button variant="outline" size="sm" onClick={printVoucher} className="gap-1.5">
                      <Printer className="h-3.5 w-3.5" />
                      Print voucher
                    </Button>
                  ) : null}
                  {isFinance ? (
                    <Button variant="outline" size="sm" onClick={printCoverSheet} className="gap-1.5">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Cover sheet
                    </Button>
                  ) : null}
                </div>
                {visible.evidence_type !== "no_receipt" ? (
                  <p className="text-[11px] text-zinc-400">
                    Vouchers print for no-receipt (petty cash) transactions only.
                  </p>
                ) : null}
              </div>

              <AmendmentForm
                key={`amend-${visible.id}:${visible.updated_at}`}
                expense={visible}
                meta={meta}
                onSaved={refresh}
              />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
