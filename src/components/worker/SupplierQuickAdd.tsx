"use client";

/**
 * Inline dialog for adding an informal supplier from the New Purchase form.
 * Only asks what the worker actually knows: name (required) + phone (optional),
 * with an optional address/location field. POSTs to /api/suppliers; a 409 means
 * the supplier already exists and the worker is told to pick it from the list.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client-api";
import type { Supplier } from "@/lib/types";
import { errorMessage, isAuthError } from "./shared";

export default function SupplierQuickAdd({
  open,
  onOpenChange,
  onCreated,
  onAuthError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (supplier: Supplier) => void;
  onAuthError: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exists, setExists] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setPhone("");
      setAddress("");
      setError(null);
      setExists(false);
    }
  }, [open]);

  const submit = async () => {
    if (name.trim().length < 2) {
      setError("Supplier name is required (at least 2 characters).");
      return;
    }
    setSaving(true);
    setError(null);
    setExists(false);
    try {
      const res = await api<{ supplier: Supplier }>("/api/suppliers", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          supplier_type: "informal",
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(address.trim() ? { address: address.trim() } : {}),
        }),
      });
      onCreated(res.supplier);
      onOpenChange(false);
    } catch (err) {
      if (isAuthError(err)) {
        onAuthError();
        return;
      }
      const msg = errorMessage(err);
      if (msg.toLowerCase().includes("exist") || msg.toLowerCase().includes("duplicate")) {
        setExists(true);
        setError(`${msg} — close this dialog and pick the existing supplier from the list below.`);
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add supplier</DialogTitle>
          <DialogDescription>
            For market vendors, roadside sellers and other informal suppliers. Only the name is required.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="supplier-name">Supplier name *</Label>
            <Input
              id="supplier-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ama Serwaa Provisions"
              className="min-h-11"
              autoFocus
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="supplier-phone">Phone (optional)</Label>
            <Input
              id="supplier-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              placeholder="e.g. 024 123 4567"
              className="min-h-11"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="supplier-address">Location (optional)</Label>
            <Input
              id="supplier-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Ashaiman market, stall 14"
              className="min-h-11"
            />
          </div>
          {error ? (
            <p className={`rounded-md border px-3 py-2 text-sm ${exists ? "border-amber-300 bg-amber-50 text-amber-900" : "border-rose-300 bg-rose-50 text-rose-800"}`} role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" className="min-h-11 bg-emerald-700 hover:bg-emerald-800" onClick={() => void submit()} disabled={saving}>
            {saving ? "Saving…" : "Save supplier"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
