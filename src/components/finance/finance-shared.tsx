"use client";

/** Shared helpers, label maps, small UI atoms and API response types for the finance dashboard. */

import { type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import type { EvidenceType, ExpenseRecord } from "@/lib/types";

/* ------------------------------------------------------------------ types */

export type ExpensesPage = { rows: ExpenseRecord[]; total: number; page: number; pageSize: number };

export type SummaryData = {
  month: string;
  total_expenses: string;
  count_submitted: number;
  pending_supervisor: number;
  pending_finance: number;
  pending_tax: number;
  missing_invoice: number;
  missing_originals: number;
  unverified: number;
  petty_cash: number;
  by_project: { project: string; n: number; total: string }[];
  by_category: { category: string; n: number; total: string }[];
  by_supplier: { supplier: string; n: number; total: string }[];
};

export type ExceptionRow = Record<string, unknown>;
export type ExceptionReportData = { month: string; kind: string; count?: number; rows: ExceptionRow[] };

export type AuditPackDoc = { path: string; original_filename?: string | null; sha256: string; download_url: string };
export type AuditPackVoucher = { path: string; print_url: string };
export type AuditPackManifest = {
  month: string;
  generated_at: string;
  company: string;
  summary: unknown;
  counts: Record<string, number>;
  note?: string;
  files: Record<string, unknown> & { documents?: AuditPackDoc[]; vouchers?: AuditPackVoucher[]; note?: string };
};

/* ------------------------------------------------------------- formatting */

const ghsFormatter = new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatGhs(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(n)) return String(value);
  return `GHS ${ghsFormatter.format(n)}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return value.slice(0, 10);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return (
    d.toLocaleString("en-GB", {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }) + " UTC"
  );
}

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function truncate(text: string, max = 44): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/* -------------------------------------------------------------- label maps */

export const OPERATIONAL_LABELS: Record<string, string> = {
  pending_supervisor: "Pending supervisor",
  verified: "Verified",
  returned: "Returned",
  rejected: "Rejected",
};

export const FINANCE_LABELS: Record<string, string> = {
  pending_review: "Pending review",
  approved: "Approved",
  returned: "Returned",
  rejected: "Rejected",
};

export const TAX_LABELS: Record<string, string> = {
  not_assessed: "Not assessed",
  pending_review: "Pending review",
  vat_invoice_verified: "VAT invoice verified",
  vat_invoice_missing: "VAT invoice missing",
  vat_claim_not_eligible: "VAT claim not eligible",
  vat_claim_approved: "VAT claim approved",
  exception_review: "Exception review",
};

export const INCOME_TAX_LABELS: Record<string, string> = {
  not_assessed: "Not assessed",
  deductible: "Deductible",
  not_deductible: "Not deductible",
  pending_professional_review: "Pending prof. review",
};

export const PHYSICAL_LABELS: Record<string, string> = {
  original_expected: "Original expected",
  original_received: "Original received",
  matched: "Matched",
  filed: "Filed",
  missing: "Missing",
  exception_documented: "Exception documented",
  not_required: "Not required",
};

export const EVIDENCE_LABELS: Record<EvidenceType, string> = {
  vat_invoice: "VAT invoice",
  electronic_invoice: "E-invoice",
  ordinary_receipt: "Receipt",
  handwritten_receipt: "Handwritten receipt",
  no_receipt: "No receipt",
  incomplete_receipt: "Incomplete receipt",
  unclear_receipt: "Unclear receipt",
};

export const EVIDENCE_TYPES: EvidenceType[] = [
  "vat_invoice",
  "electronic_invoice",
  "ordinary_receipt",
  "handwritten_receipt",
  "no_receipt",
  "incomplete_receipt",
  "unclear_receipt",
];

export const PAYMENT_LABELS: Record<string, string> = {
  cash: "Cash",
  momo: "Mobile money",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  card: "Card",
  other: "Other",
};

export const SUPPLIER_TYPE_LABELS: Record<string, string> = {
  registered: "Registered",
  informal: "Informal",
  unknown: "Unknown",
};

export const VAT_STATUS_LABELS: Record<string, string> = {
  registered: "VAT registered",
  not_registered: "Not VAT registered",
  unknown: "VAT unknown",
  pending_verification: "VAT pending verification",
};

export const QUEUE_LABELS: Record<string, string> = {
  pending_supervisor: "Pending supervisor",
  pending_finance: "Pending finance",
  missing_originals: "Missing originals",
  missing_invoice: "Missing invoices",
  unverified: "Unverified documents",
  exceptions: "Exceptions",
};

export const QUEUES = ["pending_supervisor", "pending_finance", "missing_originals", "missing_invoice", "unverified", "exceptions"] as const;
export type QueueName = (typeof QUEUES)[number];

/* -------------------------------------------------------------- chip tones */

const TONE_EMERALD = "border-emerald-200 bg-emerald-50 text-emerald-700";
const TONE_AMBER = "border-amber-200 bg-amber-50 text-amber-800";
const TONE_ROSE = "border-rose-200 bg-rose-50 text-rose-700";
const TONE_ZINC = "border-zinc-200 bg-zinc-50 text-zinc-600";

const STATUS_TONE: Record<string, string> = {
  verified: TONE_EMERALD,
  approved: TONE_EMERALD,
  matched: TONE_EMERALD,
  filed: TONE_EMERALD,
  original_received: TONE_EMERALD,
  vat_invoice_verified: TONE_EMERALD,
  vat_claim_approved: TONE_EMERALD,
  deductible: TONE_EMERALD,
  registered: TONE_EMERALD,
  pending_supervisor: TONE_AMBER,
  pending_review: TONE_AMBER,
  original_expected: TONE_AMBER,
  pending_professional_review: TONE_AMBER,
  pending_verification: TONE_AMBER,
  returned: TONE_AMBER,
  rejected: TONE_ROSE,
  missing: TONE_ROSE,
  vat_invoice_missing: TONE_ROSE,
  vat_claim_not_eligible: TONE_ROSE,
  exception_review: TONE_ROSE,
  exception_documented: TONE_ROSE,
  voided: TONE_ROSE,
  not_assessed: TONE_ZINC,
  not_deductible: TONE_ZINC,
  not_required: TONE_ZINC,
  unknown: TONE_ZINC,
  not_registered: TONE_ZINC,
};

function humanize(value: string): string {
  return value.replace(/_/g, " ");
}

export function StatusChip({ value, map }: { value: string | null | undefined; map?: Record<string, string> }) {
  if (!value) return <span className="text-zinc-300">—</span>;
  const tone = STATUS_TONE[value] ?? TONE_ZINC;
  return (
    <Badge variant="outline" className={cn("max-w-full truncate px-1.5 py-0 text-[11px] font-normal", tone)}>
      {(map && map[value]) || humanize(value)}
    </Badge>
  );
}

const EVIDENCE_TONE: Partial<Record<EvidenceType, string>> = {
  no_receipt: TONE_ROSE,
  incomplete_receipt: TONE_AMBER,
  unclear_receipt: TONE_AMBER,
};

export function EvidenceChip({ value }: { value: EvidenceType | null | undefined }) {
  if (!value) return <span className="text-zinc-300">—</span>;
  return (
    <Badge
      variant="outline"
      className={cn("max-w-full truncate px-1.5 py-0 text-[11px] font-normal", EVIDENCE_TONE[value] ?? TONE_ZINC)}
    >
      {EVIDENCE_LABELS[value] ?? humanize(value)}
    </Badge>
  );
}

export function DocStatusChip({ value }: { value: string }) {
  const tone = value === "verified" ? TONE_EMERALD : value === "rejected" ? TONE_ROSE : TONE_AMBER;
  return (
    <Badge variant="outline" className={cn("px-1.5 py-0 text-[11px] font-normal capitalize", tone)}>
      {value}
    </Badge>
  );
}

/* ------------------------------------------------------------- UI helpers */

export function Dash() {
  return <span className="text-zinc-300">—</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">{label}</div>
      <div className="text-sm leading-5 text-zinc-800 break-words">{children}</div>
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
      <span className="min-w-0 break-words">{message}</span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} className="shrink-0 text-xs font-medium text-rose-600 underline">
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

export function OkNote({ children }: { children: ReactNode }) {
  return <p className="text-xs font-medium text-emerald-700">{children}</p>;
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return <div className="animate-pulse py-6 text-center text-sm text-zinc-400">{label}</div>;
}

/* ------------------------------------------------------------ fetch helpers */

/** POST one of the /api/expenses/{id}/action variants. Throws ApiError with the server message. */
export function expenseAction(id: string, body: Record<string, unknown>): Promise<unknown> {
  return api(`/api/expenses/${id}/action`, { method: "POST", body: JSON.stringify(body) });
}

export async function fetchBlob(path: string): Promise<Blob> {
  const res = await fetch(path, { credentials: "include" });
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${path}`);
  return res.blob();
}

export async function fetchTextFile(path: string): Promise<string> {
  const res = await fetch(path, { credentials: "include" });
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${path}`);
  return res.text();
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Raw JSON view of a payload for AI provenance. */
export function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="mt-1 max-h-44 overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-2 text-[11px] leading-4 text-zinc-600">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
