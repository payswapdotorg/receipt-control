"use client";

/**
 * Shared helpers and small presentational pieces for the Worker PWA.
 * Palette rules: zinc base, emerald = success/online, amber = warnings/offline,
 * rose = errors/rejected. No indigo/blue anywhere.
 */
import { Badge } from "@/components/ui/badge";
import { ApiError } from "@/lib/client-api";
import type { AuditEvent, EvidenceType } from "@/lib/types";

/* ------------------------------- formatting -------------------------------- */

const ghsFormatter = new Intl.NumberFormat("en-GH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatGHS(value: string | number | null | undefined): string {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return `GHS ${ghsFormatter.format(Number.isFinite(n) ? n : 0)}`;
}

/** "2026-12-11T00:00:00.000Z" | "2026-12-11" -> "11 Dec 2026" (no TZ shifting). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = value.slice(0, 10);
  const [y, m, day] = d.split("-").map((x) => Number(x));
  if (!y || !m || !day) return d;
  return new Date(y, m - 1, day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function todayLocal(): string {
  const d = new Date();
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/* --------------------------------- labels ---------------------------------- */

export const EVIDENCE_LABELS: Record<EvidenceType, string> = {
  vat_invoice: "VAT invoice",
  electronic_invoice: "Electronic invoice",
  ordinary_receipt: "Ordinary receipt",
  handwritten_receipt: "Handwritten receipt",
  no_receipt: "No receipt",
  incomplete_receipt: "Incomplete receipt",
  unclear_receipt: "Unclear receipt",
};

export const PAYMENT_LABELS: Record<string, string> = {
  cash: "Cash",
  momo: "Mobile money",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  card: "Card",
  other: "Other",
};

export const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "momo", label: "Mobile money" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];

export const REFERENCE_METHODS = ["momo", "bank_transfer", "cheque"];

export const RECEIPT_KINDS: { value: EvidenceType; label: string }[] = [
  { value: "ordinary_receipt", label: "Ordinary receipt" },
  { value: "vat_invoice", label: "VAT invoice" },
  { value: "electronic_invoice", label: "Electronic invoice" },
  { value: "handwritten_receipt", label: "Handwritten receipt" },
];

export const DOC_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "supplier_receipt", label: "Supplier receipt" },
  { value: "vat_invoice", label: "VAT invoice" },
  { value: "handwritten_receipt", label: "Handwritten receipt" },
  { value: "payment_confirmation", label: "Payment confirmation" },
  { value: "delivery_note", label: "Delivery note" },
  { value: "waybill", label: "Waybill" },
  { value: "purchase_order", label: "Purchase order" },
  { value: "material_request", label: "Material request" },
  { value: "site_acknowledgment", label: "Site acknowledgment" },
  { value: "photo", label: "Photo of goods" },
  { value: "other", label: "Other document" },
];

export const ORIGIN_OPTIONS: { value: string; label: string }[] = [
  { value: "supplier_issued", label: "Supplier issued" },
  { value: "company_issued", label: "Company issued" },
  { value: "unknown", label: "Unknown" },
];

const STATUS_TEXT: Record<string, string> = {
  pending_supervisor: "Waiting for supervisor",
  verified: "Verified",
  returned: "Returned for clarification",
  rejected: "Rejected",
  pending_review: "Pending review",
  approved: "Approved",
  not_assessed: "Not assessed",
  deductible: "Deductible",
  not_deductible: "Not deductible",
  pending_professional_review: "Pending professional review",
  original_expected: "Original expected",
  original_received: "Original received",
  matched: "Matched with receipt",
  filed: "Filed",
  missing: "Missing",
  exception_documented: "Exception documented",
  not_required: "Not required",
};

export function statusText(value: string): string {
  return STATUS_TEXT[value] ?? value;
}

/** Tailwind classes for a status value. */
export function statusClasses(value: string): string {
  if (["verified", "approved", "matched", "filed", "original_received", "deductible", "vat_invoice_verified", "vat_claim_approved"].includes(value))
    return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (["returned", "exception_documented", "pending_review", "pending_professional_review", "vat_invoice_missing", "vat_claim_not_eligible", "exception_review"].includes(value))
    return "border-amber-300 bg-amber-50 text-amber-800";
  if (["rejected", "missing", "not_deductible"].includes(value)) return "border-rose-300 bg-rose-50 text-rose-800";
  return "border-zinc-300 bg-zinc-50 text-zinc-700";
}

export function EvidenceChip({ type }: { type: string }) {
  const cls =
    type === "vat_invoice" || type === "electronic_invoice"
      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
      : type === "no_receipt"
        ? "border-rose-300 bg-rose-50 text-rose-800"
        : type === "incomplete_receipt" || type === "unclear_receipt"
          ? "border-amber-300 bg-amber-50 text-amber-800"
          : "border-zinc-300 bg-zinc-50 text-zinc-700";
  return (
    <Badge variant="outline" className={`text-[11px] font-medium ${cls}`}>
      {EVIDENCE_LABELS[type as EvidenceType] ?? type}
    </Badge>
  );
}

export function StatusChip({ value }: { value: string }) {
  return (
    <Badge variant="outline" className={`text-[11px] font-medium ${statusClasses(value)}`}>
      {statusText(value)}
    </Badge>
  );
}

export const SUPPLIER_TYPE_LABELS: Record<string, string> = {
  registered: "Registered",
  informal: "Informal",
  unknown: "Unknown",
};

export const VAT_STATUS_LABELS: Record<string, string> = {
  registered: "VAT registered",
  not_registered: "Not VAT registered",
  unknown: "VAT status unknown",
  pending_verification: "VAT verification pending",
};

/* --------------------------- auth + audit helpers --------------------------- */

export function isAuthError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Unexpected error";
}

export type ReturnReason = { comment: string; at: string; actor: string | null; stage: string };

/** Latest `*_verification.return` audit event comment, for "returned for clarification". */
export function latestReturnReason(history: AuditEvent[] | undefined | null): ReturnReason | null {
  if (!history?.length) return null;
  const events = history.filter((h) => h.action.endsWith("_verification.return"));
  const last = events[events.length - 1];
  if (!last) return null;
  const details = (last.details ?? {}) as Record<string, unknown>;
  const comment = typeof details.comment === "string" && details.comment.trim() ? details.comment.trim() : "No comment recorded";
  const stage = last.action.startsWith("operational") ? "Supervisor" : "Finance";
  return { comment, at: last.at, actor: last.actor_name ?? null, stage };
}

const AUDIT_ACTION_TEXT: Record<string, string> = {
  "expense.created": "Submitted by worker",
  "expense.update": "Record updated",
  "expense.void": "Voided",
  "operational_verification.approve": "Supervisor verified",
  "operational_verification.return": "Supervisor returned for clarification",
  "operational_verification.reject": "Supervisor rejected",
  "finance_verification.approve": "Finance approved",
  "finance_verification.return": "Finance returned for clarification",
  "finance_verification.reject": "Finance rejected",
  "physical.status": "Physical document status updated",
  "tax.assessment": "Tax assessment",
};

export function auditActionText(action: string): string {
  return AUDIT_ACTION_TEXT[action] ?? action.replaceAll("_", " ").replaceAll(".", " — ");
}

export function auditComment(details: Record<string, unknown> | undefined): string | null {
  if (!details) return null;
  const c = details.comment ?? details.reason ?? details.decision ?? details.status;
  return typeof c === "string" && c.trim() ? c.trim() : null;
}

/* ------------------------------ file handling ------------------------------- */

export const MAX_FILE_BYTES = 12 * 1024 * 1024; // 12 MB server limit

export type StoredFile = { name: string; mime: string; dataUrl: string; docType: string; origin: string };

function readAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode failed"));
    img.src = src;
  });
}

/** Rough byte size of a data URL (base64). */
function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Math.floor((base64.length * 3) / 4);
}

/**
 * Read a picked/captured file for storage + upload.
 * Original quality is kept; canvas downsizing is applied ONLY when the longest
 * edge exceeds 2560 px (server rule). HEIC images that cannot be decoded in the
 * browser are stored as-is.
 * Throws with a user-readable message when the file is invalid or > 12 MB.
 */
export async function prepareFile(file: File): Promise<StoredFile> {
  const lower = file.name.toLowerCase();
  const isHeic = file.type.includes("heic") || file.type.includes("heif") || lower.endsWith(".heic") || lower.endsWith(".heif");
  const isImage = file.type.startsWith("image/") || isHeic;
  const isPdf = file.type === "application/pdf" || lower.endsWith(".pdf");
  if (!isImage && !isPdf) {
    throw new Error("Only photos (JPEG, PNG, WebP, HEIC) or PDF documents are accepted");
  }
  if (!isImage && file.size > MAX_FILE_BYTES) {
    throw new Error(`File is ${Math.ceil(file.size / 1024 / 1024)} MB — the 12 MB limit applies to every document`);
  }

  let dataUrl = await readAsDataURL(file);
  let mime = file.type || (isHeic ? "image/heic" : "application/pdf");
  let name = file.name;

  // Non-aggressive downsize: only above 2560px longest edge, still high quality.
  if (isImage && !isHeic) {
    try {
      const img = await loadImage(dataUrl);
      const longest = Math.max(img.naturalWidth, img.naturalHeight);
      if (longest > 2560) {
        const scale = 2560 / longest;
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          dataUrl = canvas.toDataURL("image/jpeg", 0.92);
          mime = "image/jpeg";
          name = name.replace(/\.[^.]+$/, "") + ".jpg";
        }
      }
    } catch {
      /* keep original bytes */
    }
  }

  if (dataUrlBytes(dataUrl) > MAX_FILE_BYTES) {
    throw new Error(`File is over the 12 MB limit even after resizing — use a smaller photo`);
  }
  return { name, mime, dataUrl, docType: "supplier_receipt", origin: "supplier_issued" };
}
