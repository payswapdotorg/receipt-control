"use client";

/**
 * New Purchase form — the 1-2 minute worker submission flow.
 *
 * ONLINE (default): POST /api/expenses then sequentially apiUpload each file.
 * OFFLINE or "Save on device" toggle: enqueue() into the IndexedDB queue; the
 * internal ID is generated on the device and nothing is claimed as received
 * until the server confirms the sync.
 */
import { useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileQuestion,
  FileText,
  FileWarning,
  FileX2,
  Loader2,
  Paperclip,
  Printer,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { api, apiUpload } from "@/lib/client-api";
import { enqueue } from "@/lib/offline";
import type { EvidenceType, Meta, Supplier } from "@/lib/types";
import SupplierQuickAdd from "./SupplierQuickAdd";
import {
  DOC_TYPE_OPTIONS,
  ORIGIN_OPTIONS,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  RECEIPT_KINDS,
  REFERENCE_METHODS,
  SUPPLIER_TYPE_LABELS,
  VAT_STATUS_LABELS,
  formatGHS,
  isAuthError,
  prepareFile,
  todayLocal,
  type StoredFile,
} from "./shared";

type EvidenceMode = "photo" | "upload" | "no_receipt" | "incomplete" | "unclear";

type PreparedFile = StoredFile & { id: string; image: boolean };

type DocOutcome = { name: string; ok: boolean; error?: string };

type SuccessState =
  | {
      kind: "server";
      internalId: string;
      serverId: string;
      amount: string;
      warnings: string[];
      docs: DocOutcome[];
    }
  | {
      kind: "queued";
      internalId: string;
      amount: string;
      fileCount: number;
    };

const DESCRIPTION_HELPER = `Say WHAT was bought, HOW MUCH, from WHOM, for WHICH project — auditors reject receipts that just say "Materials".`;

const EVIDENCE_MODES: { value: EvidenceMode; title: string; subtitle: string; icon: typeof Camera }[] = [
  { value: "photo", title: "Photograph receipt", subtitle: "Take a photo of the paper receipt now", icon: Camera },
  { value: "upload", title: "Upload document", subtitle: "Attach a photo, scan or PDF from this device", icon: Paperclip },
  { value: "no_receipt", title: "Supplier did NOT issue a receipt", subtitle: "Reason is required (min 10 characters)", icon: FileX2 },
  { value: "incomplete", title: "Receipt is incomplete", subtitle: "Missing details — describe what is missing", icon: FileWarning },
  { value: "unclear", title: "Receipt is unclear", subtitle: "Illegible or damaged — explain what is unclear", icon: FileQuestion },
];

function parseNum(v: string): number | null {
  const t = v.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const emptyDefaults = {
  projectId: "",
  categoryId: "",
  supplierId: "",
  supplierSearch: "",
  supplierName: "",
  supplierPhone: "",
  supplierLocation: "",
  description: "",
  quantity: "",
  unit: "",
  unitPrice: "",
  amount: "",
  paymentMethod: "cash",
  paymentReference: "",
  transactionDate: todayLocal(),
  supplierInvoiceNumber: "",
  supplierReceiptNumber: "",
};

export default function NewPurchase({
  meta,
  online,
  onAuthError,
  onOpenQueue,
}: {
  meta: Meta;
  online: boolean;
  onAuthError: () => void;
  onOpenQueue: () => void;
}) {
  const { toast } = useToast();

  const [form, setForm] = useState(emptyDefaults);
  const [evidenceMode, setEvidenceMode] = useState<EvidenceMode>("photo");
  const [receiptKind, setReceiptKind] = useState<EvidenceType>("ordinary_receipt");
  const [noReceiptReason, setNoReceiptReason] = useState("");
  const [clarification, setClarification] = useState("");
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [saveToDevice, setSaveToDevice] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessState | null>(null);
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof typeof emptyDefaults>(key: K, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const evidenceType: EvidenceType =
    evidenceMode === "photo" || evidenceMode === "upload" ? receiptKind : evidenceMode === "no_receipt" ? "no_receipt" : evidenceMode === "incomplete" ? "incomplete_receipt" : "unclear_receipt";

  const selectedSupplier = meta.suppliers.find((s) => s.id === form.supplierId) ?? null;

  const filteredSuppliers = meta.suppliers.filter((s) => {
    const q = form.supplierSearch.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || (s.phone ?? "").includes(q);
  });

  /* ------------------------------ file handling ----------------------------- */

  const addFiles = async (list: FileList | null, defaults: { image: boolean }) => {
    if (!list?.length) return;
    const newErrors: string[] = [];
    const prepared: PreparedFile[] = [];
    for (const file of Array.from(list)) {
      try {
        const stored = await prepareFile(file);
        prepared.push({
          ...stored,
          docType: defaults.image ? "supplier_receipt" : "other",
          origin: defaults.image ? "supplier_issued" : file.type === "application/pdf" ? "unknown" : "supplier_issued",
          id: crypto.randomUUID(),
          image: stored.mime.startsWith("image/"),
        });
      } catch (err) {
        newErrors.push(`${file.name}: ${err instanceof Error ? err.message : "could not be read"}`);
      }
    }
    if (newErrors.length) setFileErrors(newErrors);
    else setFileErrors([]);
    if (prepared.length) {
      setFiles((prev) => [...prev, ...prepared]);
      toast({ title: prepared.length === 1 ? "1 document attached" : `${prepared.length} documents attached` });
    }
  };

  const updateFile = (id: string, patch: Partial<PreparedFile>) =>
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));

  /* ------------------------------ amount helper ------------------------------ */

  const onQtyChange = (value: string) => {
    set("quantity", value);
    const q = parseNum(value);
    const p = parseNum(form.unitPrice);
    if (q !== null && q > 0 && p !== null && p > 0) set("amount", (q * p).toFixed(2));
  };

  const onUnitPriceChange = (value: string) => {
    set("unitPrice", value);
    const q = parseNum(form.quantity);
    const p = parseNum(value);
    if (q !== null && q > 0 && p !== null && p > 0) set("amount", (q * p).toFixed(2));
  };

  /* -------------------------------- validation ------------------------------- */

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!form.transactionDate) e.transactionDate = "Date is required.";
    if (!form.projectId) e.projectId = "Pick the project or site this purchase belongs to.";
    if (form.description.trim().length < 3) e.description = "Describe the purchase (at least 3 characters) — be specific.";
    const amount = parseNum(form.amount);
    if (amount === null || amount <= 0) e.amount = "Enter the amount in Ghana cedis (greater than 0).";
    if (evidenceType === "no_receipt" && noReceiptReason.trim().length < 10)
      e.noReceiptReason = "Explain why there is no receipt (at least 10 characters).";
    if ((evidenceType === "incomplete_receipt" || evidenceType === "unclear_receipt") && clarification.trim().length < 10)
      e.clarification = "Tell the auditors exactly what is missing or unclear (at least 10 characters).";
    setErrors(e);
    if (Object.keys(e).length) {
      toast({ title: "Check the highlighted fields", variant: "destructive" });
      return false;
    }
    return true;
  }

  /* --------------------------------- payload --------------------------------- */

  const buildPayload = (): Record<string, unknown> => {
    const amount = parseNum(form.amount) ?? 0;
    const p: Record<string, unknown> = {
      transaction_date: form.transactionDate,
      description: form.description.trim(),
      amount: amount.toFixed(2),
      payment_method: form.paymentMethod,
      evidence_type: evidenceType,
    };
    if (form.projectId) p.project_id = form.projectId;
    if (form.categoryId) p.category_id = form.categoryId;
    if (form.supplierId) p.supplier_id = form.supplierId;
    else if (form.supplierName.trim()) p.supplier_name = form.supplierName.trim();
    if (form.supplierPhone.trim()) p.supplier_phone = form.supplierPhone.trim();
    if (form.supplierLocation.trim()) p.supplier_location = form.supplierLocation.trim();
    if (parseNum(form.quantity) !== null) p.quantity = String(parseNum(form.quantity));
    if (form.unit.trim()) p.unit = form.unit.trim();
    if (parseNum(form.unitPrice) !== null) p.unit_price = parseNum(form.unitPrice)!.toFixed(2);
    if (form.paymentReference.trim()) p.payment_reference = form.paymentReference.trim();
    if (form.supplierInvoiceNumber.trim()) p.supplier_invoice_number = form.supplierInvoiceNumber.trim();
    if (form.supplierReceiptNumber.trim()) p.supplier_receipt_number = form.supplierReceiptNumber.trim();
    if (evidenceType === "no_receipt") p.no_receipt_reason = noReceiptReason.trim();
    if (evidenceType === "incomplete_receipt" || evidenceType === "unclear_receipt") p.clarification = clarification.trim();
    return p;
  };

  /* ------------------------------ document upload ----------------------------- */

  const uploadOne = async (expenseId: string, f: StoredFile): Promise<void> => {
    const blob = await (await fetch(f.dataUrl)).blob();
    const fd = new FormData();
    fd.set("file", blob, f.name);
    fd.set("expense_id", expenseId);
    fd.set("doc_type", f.docType);
    fd.set("origin", f.origin);
    await apiUpload("/api/documents", fd);
  };

  const uploadDocs = async (expenseId: string, list: PreparedFile[]): Promise<DocOutcome[]> => {
    const outcomes: DocOutcome[] = [];
    setUploadProgress({ done: 0, total: list.length });
    for (let i = 0; i < list.length; i++) {
      setSubmitStage(`Uploading document ${i + 1} of ${list.length}…`);
      try {
        await uploadOne(expenseId, list[i]);
        outcomes.push({ name: list[i].name, ok: true });
      } catch (err) {
        if (isAuthError(err)) throw err;
        outcomes.push({ name: list[i].name, ok: false, error: err instanceof Error ? err.message : "Upload failed" });
      }
      setUploadProgress({ done: i + 1, total: list.length });
    }
    setUploadProgress(null);
    return outcomes;
  };

  /* ---------------------------------- submit --------------------------------- */

  const retryDocs = async (serverId: string, failed: DocOutcome[]) => {
    const retryList = files.filter((f) => failed.some((d) => !d.ok && d.name === f.name));
    if (!retryList.length) return;
    setSubmitting(true);
    try {
      const outcomes = await uploadDocs(serverId, retryList);
      setSuccess((prev) =>
        prev && prev.kind === "server"
          ? { ...prev, docs: prev.docs.map((d) => (d.ok ? d : outcomes.find((o) => o.name === d.name) ?? d)) }
          : prev,
      );
      const stillFailed = outcomes.filter((o) => !o.ok).length;
      toast({
        title: stillFailed ? `${stillFailed} upload(s) still failing` : "All documents uploaded",
        variant: stillFailed ? "destructive" : "default",
      });
    } catch (err) {
      if (isAuthError(err)) {
        onAuthError();
        return;
      }
      toast({ title: "Retry failed", description: err instanceof Error ? err.message : "Upload failed", variant: "destructive" });
    } finally {
      setSubmitting(false);
      setSubmitStage(null);
    }
  };

  const submit = async () => {
    if (submitting) return;
    if (!validate()) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitStage(online && !saveToDevice ? "Sending purchase record…" : "Saving on this device…");

    const goOffline = !online || saveToDevice;
    try {
      if (goOffline) {
        const record = await enqueue(buildPayload(), files.map(({ id: _id, image: _image, ...rest }) => rest));
        setSuccess({
          kind: "queued",
          internalId: record.internalId,
          amount: form.amount,
          fileCount: files.length,
        });
        toast({ title: "Saved on this device", description: "It will sync automatically when you are online." });
      } else {
        const res = await api<{ expense: { id: string; internal_id: string; amount: string }; warnings: string[] }>("/api/expenses", {
          method: "POST",
          body: JSON.stringify(buildPayload()),
        });
        const docs = files.length ? await uploadDocs(res.expense.id, files) : [];
        setSuccess({
          kind: "server",
          internalId: res.expense.internal_id,
          serverId: res.expense.id,
          amount: res.expense.amount,
          warnings: res.warnings ?? [],
          docs,
        });
        toast({
          title: `Purchase ${res.expense.internal_id} recorded`,
          description: res.warnings?.length ? "Read the server notices below." : undefined,
        });
        if (res.warnings?.length) {
          toast({ title: "Server notices", description: res.warnings[0], variant: "destructive" });
        }
      }
    } catch (err) {
      if (isAuthError(err)) {
        onAuthError();
        return;
      }
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setSubmitError(msg);
      toast({ title: "Could not submit", description: msg, variant: "destructive" });
    } finally {
      setSubmitting(false);
      setSubmitStage(null);
    }
  };

  const resetForm = () => {
    setForm(emptyDefaults);
    setEvidenceMode("photo");
    setReceiptKind("ordinary_receipt");
    setNoReceiptReason("");
    setClarification("");
    setFiles([]);
    setFileErrors([]);
    setSaveToDevice(false);
    setErrors({});
    setSubmitError(null);
    setSuccess(null);
    setUploadProgress(null);
  };

  /* ---------------------------------- render --------------------------------- */

  if (success) {
    return (
      <div className="space-y-4">
        {success.kind === "server" ? (
          <Card className="border-emerald-300 bg-emerald-50">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
                <div className="min-w-0 flex-1 space-y-3">
                  <div>
                    <p className="text-sm font-medium text-emerald-900">Purchase recorded by the server</p>
                    <p className="mt-1 font-mono text-xl font-bold tracking-wide text-emerald-900 select-all">{success.internalId}</p>
                    <p className="text-xs text-emerald-800">
                      Internal ID — write this on the paper receipt and keep it with the file.
                    </p>
                  </div>
                  <p className="text-sm text-zinc-700">
                    Amount: <span className="font-semibold">{formatGHS(success.amount)}</span>
                  </p>

                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                    <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900">
                      <AlertTriangle className="h-4 w-4" /> Server notices
                    </p>
                    {success.warnings.length ? (
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-900">
                        {success.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-sm text-amber-900">No duplicate or policy warnings.</p>
                    )}
                  </div>

                  {success.docs.length ? (
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium text-zinc-800">Documents</p>
                      {success.docs.map((d, i) => (
                        <div key={i} className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            {d.ok ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                            )}
                            <span className="min-w-0 truncate text-zinc-700">{d.name}</span>
                          </span>
                          {d.ok ? (
                            <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800">
                              Uploaded
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="min-h-9 border-rose-300 text-rose-800"
                              disabled={submitting}
                              onClick={() => void retryDocs(success.serverId, success.docs)}
                            >
                              Retry upload
                            </Button>
                          )}
                          {!d.ok && d.error ? (
                            <span className="sr-only">{d.error}</span>
                          ) : null}
                        </div>
                      ))}
                      {success.docs.some((d) => !d.ok) ? (
                        <p className="text-xs text-rose-700">
                          {success.docs.find((d) => !d.ok)?.error} — the purchase record itself is safe; retry the upload above.
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {evidenceType === "no_receipt" ? (
                      <Button
                        className="min-h-11 bg-zinc-900 hover:bg-zinc-800"
                        onClick={() => window.open(`/api/expenses/${success.serverId}/print/voucher`, "_blank")}
                      >
                        <Printer className="h-4 w-4" /> Print voucher
                      </Button>
                    ) : null}
                    <Button className="min-h-11 bg-emerald-700 hover:bg-emerald-800" onClick={resetForm}>
                      Done
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-amber-300 bg-amber-50">
            <CardContent className="pt-6">
              <div className="flex items-start gap-3">
                <Camera className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
                <div className="min-w-0 flex-1 space-y-3">
                  <div>
                    <p className="text-sm font-medium text-amber-900">
                      {online ? "Saved on this device — waiting to sync" : "Saved offline on this device"}
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold tracking-wide text-amber-900 select-all">{success.internalId}</p>
                    <p className="text-xs text-amber-800">
                      Device-assigned internal ID. Write it on the paper receipt now.
                    </p>
                  </div>
                  <p className="text-sm text-zinc-700">
                    Amount: <span className="font-semibold">{formatGHS(success.amount)}</span>
                    {success.fileCount ? <> · {success.fileCount} photo/document{success.fileCount > 1 ? "s" : ""} stored on the phone</> : null}
                  </p>
                  <p className="rounded-md border border-amber-300 bg-white px-3 py-2 text-sm text-amber-900">
                    The record and photos stay on this phone and are sent automatically when you are back online.
                    The office has NOT received it yet — do not treat it as submitted until the sync queue shows it as sent.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button className="min-h-11 bg-amber-600 hover:bg-amber-700" onClick={onOpenQueue}>
                      Open sync queue
                    </Button>
                    <Button variant="outline" className="min-h-11" onClick={resetForm}>
                      Record another purchase
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Step 1 — Project */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-sm font-semibold text-zinc-900">1 · Project / site</p>
          <div className="grid gap-1.5">
            <Label htmlFor="project">Where was this bought for? *</Label>
            <Select
              value={form.projectId}
              onValueChange={(v) => set("projectId", v)}
            >
              <SelectTrigger id="project" className="min-h-11 w-full" aria-invalid={!!errors.projectId}>
                <SelectValue placeholder="Select project or site" />
              </SelectTrigger>
              <SelectContent>
                {meta.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id} disabled={p.status !== "active"}>
                    {p.code} — {p.name}
                    {p.company_wide ? " (company-wide)" : ""}
                    {p.status !== "active" ? " (completed)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.projectId ? <p className="text-xs text-rose-700">{errors.projectId}</p> : null}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="category">Category (optional)</Label>
            <Select value={form.categoryId} onValueChange={(v) => set("categoryId", v)}>
              <SelectTrigger id="category" className="min-h-11 w-full">
                <SelectValue placeholder="e.g. Cement & Aggregates" />
              </SelectTrigger>
              <SelectContent>
                {meta.categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Step 2 — Supplier */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-sm font-semibold text-zinc-900">2 · Supplier</p>
          {selectedSupplier ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-emerald-900">{selectedSupplier.name}</p>
                <p className="text-xs text-emerald-800">
                  {SUPPLIER_TYPE_LABELS[selectedSupplier.supplier_type] ?? selectedSupplier.supplier_type}
                  {selectedSupplier.phone ? ` · ${selectedSupplier.phone}` : ""}
                </p>
              </div>
              <Button variant="outline" size="sm" className="min-h-9 shrink-0" onClick={() => set("supplierId", "")}>
                Change
              </Button>
            </div>
          ) : (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="supplier-search">Search supplier list</Label>
                <Input
                  id="supplier-search"
                  value={form.supplierSearch}
                  onChange={(e) => set("supplierSearch", e.target.value)}
                  placeholder="Type a name or phone number…"
                  className="min-h-11"
                />
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 p-1">
                {filteredSuppliers.length ? (
                  filteredSuppliers.slice(0, 30).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-zinc-100"
                      onClick={() => {
                        set("supplierId", s.id);
                        set("supplierName", "");
                        if (s.phone) set("supplierPhone", s.phone);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-zinc-900">{s.name}</span>
                        <span className="block truncate text-xs text-zinc-500">
                          {SUPPLIER_TYPE_LABELS[s.supplier_type] ?? s.supplier_type}
                          {s.phone ? ` · ${s.phone}` : ""}
                        </span>
                      </span>
                      {s.verified ? <Badge className="bg-emerald-600 text-white">Verified</Badge> : null}
                    </button>
                  ))
                ) : (
                  <p className="px-2.5 py-3 text-sm text-zinc-500">No supplier matches that search.</p>
                )}
                {filteredSuppliers.length > 30 ? (
                  <p className="px-2.5 py-2 text-xs text-zinc-500">
                    Showing first 30 of {filteredSuppliers.length} — keep typing to narrow down.
                  </p>
                ) : null}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="supplier-name-free">Or type a payee name not in the list</Label>
                <Input
                  id="supplier-name-free"
                  value={form.supplierName}
                  onChange={(e) => {
                    set("supplierName", e.target.value);
                    if (form.supplierId) set("supplierId", "");
                  }}
                  placeholder="Free text — e.g. roadside sand seller"
                  className="min-h-11"
                />
              </div>
              <Button variant="outline" className="min-h-11 w-full" onClick={() => setSupplierDialogOpen(true)}>
                <UserPlus className="h-4 w-4" /> Add supplier
              </Button>
            </>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-phone">Supplier phone (optional)</Label>
              <Input
                id="supplier-phone"
                value={form.supplierPhone}
                onChange={(e) => set("supplierPhone", e.target.value)}
                inputMode="tel"
                className="min-h-11"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-location">Bought from / location (optional)</Label>
              <Input
                id="supplier-location"
                value={form.supplierLocation}
                onChange={(e) => set("supplierLocation", e.target.value)}
                className="min-h-11"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Step 3 — What, how much */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-sm font-semibold text-zinc-900">3 · What did you buy?</p>
          <div className="grid gap-1.5">
            <Label htmlFor="description">Description *</Label>
            <Textarea
              id="description"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              rows={3}
              placeholder="e.g. 20 bags of Dangote cement for block moulding at Tema site, from Sena Building Materials"
              className="min-h-20"
              aria-invalid={!!errors.description}
            />
            <p className="text-xs text-zinc-500">{DESCRIPTION_HELPER}</p>
            {errors.description ? <p className="text-xs text-rose-700">{errors.description}</p> : null}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="quantity">Quantity</Label>
              <Input
                id="quantity"
                value={form.quantity}
                onChange={(e) => onQtyChange(e.target.value)}
                inputMode="decimal"
                placeholder="20"
                className="min-h-11"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="unit">Unit</Label>
              <Input
                id="unit"
                value={form.unit}
                onChange={(e) => set("unit", e.target.value)}
                placeholder="bags"
                className="min-h-11"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="unit-price">Unit price (GHS)</Label>
              <Input
                id="unit-price"
                value={form.unitPrice}
                onChange={(e) => onUnitPriceChange(e.target.value)}
                inputMode="decimal"
                placeholder="92.50"
                className="min-h-11"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="amount">Amount (GHS) *</Label>
            <Input
              id="amount"
              value={form.amount}
              onChange={(e) => set("amount", e.target.value)}
              inputMode="decimal"
              placeholder="1850.00"
              className="min-h-12 text-lg font-semibold"
              aria-invalid={!!errors.amount}
            />
            {form.quantity && form.unitPrice && parseNum(form.quantity) !== null && parseNum(form.unitPrice) !== null ? (
              <p className="text-xs text-emerald-700">
                Auto-filled from quantity × unit price = {formatGHS((parseNum(form.quantity) ?? 0) * (parseNum(form.unitPrice) ?? 0))} — edit if the total you paid is different.
              </p>
            ) : null}
            {errors.amount ? <p className="text-xs text-rose-700">{errors.amount}</p> : null}
          </div>
        </CardContent>
      </Card>

      {/* Step 4 — Payment */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-sm font-semibold text-zinc-900">4 · Payment</p>
          <div className="grid gap-1.5">
            <Label htmlFor="payment-method">How did you pay? *</Label>
            <Select value={form.paymentMethod} onValueChange={(v) => set("paymentMethod", v)}>
              <SelectTrigger id="payment-method" className="min-h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="date">Date of purchase *</Label>
            <Input
              id="date"
              type="date"
              value={form.transactionDate}
              onChange={(e) => set("transactionDate", e.target.value)}
              className="min-h-11"
              aria-invalid={!!errors.transactionDate}
            />
            {errors.transactionDate ? <p className="text-xs text-rose-700">{errors.transactionDate}</p> : null}
          </div>
          {REFERENCE_METHODS.includes(form.paymentMethod) ? (
            <div className="grid gap-1.5">
              <Label htmlFor="payment-ref">{PAYMENT_LABELS[form.paymentMethod] ?? "Payment"} reference (optional)</Label>
              <Input
                id="payment-ref"
                value={form.paymentReference}
                onChange={(e) => set("paymentReference", e.target.value)}
                placeholder="Transaction ID, cheque or transfer number"
                className="min-h-11"
              />
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-invoice-no">Supplier invoice no. (optional)</Label>
              <Input
                id="supplier-invoice-no"
                value={form.supplierInvoiceNumber}
                onChange={(e) => set("supplierInvoiceNumber", e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="supplier-receipt-no">Supplier receipt no. (optional)</Label>
              <Input
                id="supplier-receipt-no"
                value={form.supplierReceiptNumber}
                onChange={(e) => set("supplierReceiptNumber", e.target.value)}
                className="min-h-11"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Step 5 — Evidence */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-sm font-semibold text-zinc-900">5 · Evidence</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {EVIDENCE_MODES.map((m) => {
              const active = evidenceMode === m.value;
              const Icon = m.icon;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setEvidenceMode(m.value)}
                  className={`flex min-h-[60px] items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                    active ? "border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600" : "border-zinc-300 bg-white hover:bg-zinc-50"
                  }`}
                  aria-pressed={active}
                >
                  <Icon className={`h-5 w-5 shrink-0 ${active ? "text-emerald-700" : "text-zinc-400"}`} />
                  <span className="min-w-0">
                    <span className={`block text-sm font-medium ${active ? "text-emerald-900" : "text-zinc-900"}`}>{m.title}</span>
                    <span className="block text-xs text-zinc-500">{m.subtitle}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {evidenceMode === "photo" || evidenceMode === "upload" ? (
            <div className="space-y-3">
              <div className="grid gap-1.5">
                <Label htmlFor="receipt-kind">What kind of document is it?</Label>
                <Select value={receiptKind} onValueChange={(v) => setReceiptKind(v as EvidenceType)}>
                  <SelectTrigger id="receipt-kind" className="min-h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RECEIPT_KINDS.map((k) => (
                      <SelectItem key={k.value} value={k.value}>
                        {k.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button type="button" className="min-h-12 bg-emerald-700 hover:bg-emerald-800" onClick={() => cameraInputRef.current?.click()}>
                  <Camera className="h-5 w-5" /> Take photos of receipt
                </Button>
                <Button type="button" variant="outline" className="min-h-12" onClick={() => uploadInputRef.current?.click()}>
                  <Paperclip className="h-5 w-5" /> Attach document (PDF or image)
                </Button>
              </div>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addFiles(e.target.files, { image: true });
                  e.target.value = "";
                }}
              />
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addFiles(e.target.files, { image: false });
                  e.target.value = "";
                }}
              />
              {files.length ? (
                <div className="grid grid-cols-2 gap-2">
                  {files.map((f) => (
                    <div key={f.id} className="space-y-2 rounded-lg border border-zinc-300 bg-white p-2">
                      {f.image ? (
                        <img src={f.dataUrl} alt={f.name} className="h-28 w-full rounded-md object-cover" />
                      ) : (
                        <div className="flex h-28 items-center justify-center rounded-md bg-zinc-100">
                          <FileText className="h-8 w-8 text-zinc-400" />
                        </div>
                      )}
                      <p className="truncate text-[11px] text-zinc-500">{f.name}</p>
                      <Select value={f.docType} onValueChange={(v) => updateFile(f.id, { docType: v })}>
                        <SelectTrigger className="min-h-9 w-full text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DOC_TYPE_OPTIONS.map((d) => (
                            <SelectItem key={d.value} value={d.value}>
                              {d.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={f.origin} onValueChange={(v) => updateFile(f.id, { origin: v })}>
                        <SelectTrigger className="min-h-9 w-full text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ORIGIN_OPTIONS.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-9 w-full border-rose-300 text-rose-700"
                        onClick={() => removeFile(f.id)}
                      >
                        <Trash2 className="h-4 w-4" /> Remove
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">
                  Keep the receipt photo at full quality — never shrink it. Photos default to “Supplier receipt / Supplier issued”; change the labels if a photo shows the goods instead.
                </p>
              )}
            </div>
          ) : null}

          {evidenceMode === "no_receipt" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="no-receipt-reason">Why was no receipt issued? *</Label>
              <Textarea
                id="no-receipt-reason"
                value={noReceiptReason}
                onChange={(e) => setNoReceiptReason(e.target.value)}
                rows={3}
                className="min-h-20"
                aria-invalid={!!errors.noReceiptReason}
              />
              <p className="text-xs text-zinc-500">
                Required — at least 10 characters. e.g. “Roadside coconut seller has no receipt book; paid cash 45 GHS”.
              </p>
              {errors.noReceiptReason ? <p className="text-xs text-rose-700">{errors.noReceiptReason}</p> : null}
            </div>
          ) : null}

          {evidenceMode === "incomplete" || evidenceMode === "unclear" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="clarification">What is missing or unclear? *</Label>
              <Textarea
                id="clarification"
                value={clarification}
                onChange={(e) => setClarification(e.target.value)}
                rows={3}
                className="min-h-20"
                aria-invalid={!!errors.clarification}
              />
              <p className="text-xs text-zinc-500">
                Required — at least 10 characters. Auditors need to know what to fix: e.g. “Receipt has no date and no VAT number; total is handwritten over”.
              </p>
              {errors.clarification ? <p className="text-xs text-rose-700">{errors.clarification}</p> : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Submit */}
      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-3">
            <div className="min-w-0">
              <Label htmlFor="save-device" className="text-sm font-medium">
                Save on device &amp; sync later
              </Label>
              <p className="mt-0.5 text-xs text-zinc-500">
                Poor network? Keep the record and photos on this phone with their own internal ID. They are sent automatically when you are back online.
              </p>
            </div>
            <Switch id="save-device" checked={saveToDevice} onCheckedChange={setSaveToDevice} />
          </div>

          {submitError ? (
            <p className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
              {submitError}
            </p>
          ) : null}

          {fileErrors.length ? (
            <div className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
              {fileErrors.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
            </div>
          ) : null}

          {submitting ? (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm text-zinc-700">
                <Loader2 className="h-4 w-4 animate-spin" /> {submitStage ?? "Working…"}
              </p>
              {uploadProgress ? (
                <Progress value={(uploadProgress.done / uploadProgress.total) * 100} />
              ) : null}
            </div>
          ) : null}

          <Button
            type="button"
            className="min-h-12 w-full bg-emerald-700 text-base hover:bg-emerald-800"
            disabled={submitting}
            onClick={() => void submit()}
          >
            {!online || saveToDevice ? "Save on this device" : "Submit purchase"}
          </Button>
          <p className="text-center text-xs text-zinc-500">
            {!online || saveToDevice
              ? "Stored on this phone first — syncs automatically when online."
              : "Goes straight to the office with your photos."}
          </p>
        </CardContent>
      </Card>

      <SupplierQuickAdd
        open={supplierDialogOpen}
        onOpenChange={setSupplierDialogOpen}
        onAuthError={onAuthError}
        onCreated={(supplier) => {
          set("supplierId", supplier.id);
          set("supplierName", "");
          if (supplier.phone) set("supplierPhone", supplier.phone);
          toast({ title: "Supplier added", description: `${supplier.name} is now selectable in the list.` });
        }}
      />
    </div>
  );
}
