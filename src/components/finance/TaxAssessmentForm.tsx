"use client";

/** Accountant tax assessment form — VAT + income tax fields with required note. */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import type { ExpenseRecord } from "@/lib/types";
import {
  errMessage,
  ErrorBanner,
  expenseAction,
  INCOME_TAX_LABELS,
  OkNote,
  TAX_LABELS,
} from "./finance-shared";

const TAX_OPTIONS = Object.entries(TAX_LABELS);
const INCOME_TAX_OPTIONS = Object.entries(INCOME_TAX_LABELS);

export default function TaxAssessmentForm({
  expense,
  onSaved,
}: {
  expense: ExpenseRecord;
  onSaved: () => void;
}) {
  const [taxStatus, setTaxStatus] = useState<string>(expense.tax_status);
  const [incomeTaxStatus, setIncomeTaxStatus] = useState<string>(expense.income_tax_status);
  const [invoiceNumber, setInvoiceNumber] = useState(expense.vat_invoice_number ?? "");
  const [invoiceDate, setInvoiceDate] = useState(expense.vat_invoice_date?.slice(0, 10) ?? "");
  const [taxableAmount, setTaxableAmount] = useState(expense.vat_taxable_amount ?? "");
  const [vatAmount, setVatAmount] = useState(expense.vat_amount ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // State initialises from `expense` at mount; the parent re-keys this form
  // whenever a fresh copy of the record arrives.

  const submit = async () => {
    setError(null);
    setSaved(false);
    if (!note.trim()) {
      setError("A note is required for every tax assessment.");
      return;
    }
    setBusy(true);
    try {
      await expenseAction(expense.id, {
        action: "tax",
        tax_status: taxStatus,
        income_tax_status: incomeTaxStatus,
        vat_invoice_number: invoiceNumber.trim() || null,
        vat_invoice_date: invoiceDate || null,
        vat_taxable_amount: taxableAmount.trim() || null,
        vat_amount: vatAmount.trim() || null,
        note: note.trim(),
      });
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
    <div className="space-y-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Tax assessment</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">VAT status</Label>
          <Select value={taxStatus} onValueChange={setTaxStatus}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TAX_OPTIONS.map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Income tax status</Label>
          <Select value={incomeTaxStatus} onValueChange={setIncomeTaxStatus}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {INCOME_TAX_OPTIONS.map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs" htmlFor={`vat-num-${expense.id}`}>VAT invoice number</Label>
          <Input
            id={`vat-num-${expense.id}`}
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
            placeholder="e.g. GH-VAT-118834"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs" htmlFor={`vat-date-${expense.id}`}>VAT invoice date</Label>
          <Input
            id={`vat-date-${expense.id}`}
            type="date"
            value={invoiceDate}
            onChange={(e) => setInvoiceDate(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs" htmlFor={`vat-tax-${expense.id}`}>VAT taxable amount (GHS)</Label>
          <Input
            id={`vat-tax-${expense.id}`}
            inputMode="decimal"
            value={taxableAmount}
            onChange={(e) => setTaxableAmount(e.target.value)}
            placeholder="0.00"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs" htmlFor={`vat-amt-${expense.id}`}>VAT amount (GHS)</Label>
          <Input
            id={`vat-amt-${expense.id}`}
            inputMode="decimal"
            value={vatAmount}
            onChange={(e) => setVatAmount(e.target.value)}
            placeholder="0.00"
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`tax-note-${expense.id}`}>Note (required)</Label>
        <Textarea
          id={`tax-note-${expense.id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Basis for this assessment — retained in the audit trail"
        />
      </div>
      {error ? <ErrorBanner message={error} /> : null}
      {saved ? <OkNote>Tax assessment recorded.</OkNote> : null}
      <Button onClick={submit} disabled={busy} size="sm" className="gap-1.5">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        Save tax assessment
      </Button>
    </div>
  );
}
