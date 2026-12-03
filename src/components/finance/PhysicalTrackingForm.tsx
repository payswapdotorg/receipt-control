"use client";

/** Finance physical-document tracking form — where the paper original is in the filing system. */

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
  OkNote,
  PHYSICAL_LABELS,
} from "./finance-shared";

const PHYSICAL_OPTIONS = Object.entries(PHYSICAL_LABELS);

export default function PhysicalTrackingForm({
  expense,
  onSaved,
}: {
  expense: ExpenseRecord;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<string>(expense.physical_status);
  const [filingLocation, setFilingLocation] = useState(expense.filing_location ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // State initialises from `expense` at mount; the parent re-keys this form
  // whenever a fresh copy of the record arrives.

  const submit = async () => {
    setError(null);
    setSaved(false);
    if (status === "exception_documented" && !note.trim()) {
      setError("A note is required when documenting an exception.");
      return;
    }
    setBusy(true);
    try {
      await expenseAction(expense.id, {
        action: "physical",
        physical_status: status,
        filing_location: filingLocation.trim() || null,
        note: note.trim() || null,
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
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Physical document tracking</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Physical status</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PHYSICAL_OPTIONS.map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs" htmlFor={`filing-${expense.id}`}>Filing location</Label>
          <Input
            id={`filing-${expense.id}`}
            value={filingLocation}
            onChange={(e) => setFilingLocation(e.target.value)}
            placeholder="e.g. 2026 box 1 folder A"
          />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`phys-note-${expense.id}`}>
          Note {status === "exception_documented" ? <span className="text-rose-600">(required for exceptions)</span> : <span className="text-zinc-400">(optional)</span>}
        </Label>
        <Textarea
          id={`phys-note-${expense.id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="e.g. original promised by supplier on Friday"
        />
      </div>
      {error ? <ErrorBanner message={error} /> : null}
      {saved ? <OkNote>Physical tracking updated.</OkNote> : null}
      <Button onClick={submit} disabled={busy} size="sm" className="gap-1.5">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        Save physical status
      </Button>
    </div>
  );
}
