"use client";

/** Suppliers tab — searchable register with edit dialog for finance/accountant/admin. */

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import { api } from "@/lib/client-api";
import type { SessionUser, Supplier } from "@/lib/types";
import {
  errMessage,
  ErrorBanner,
  OkNote,
  StatusChip,
  SUPPLIER_TYPE_LABELS,
  VAT_STATUS_LABELS,
} from "./finance-shared";

type SuppliersResponse = { suppliers: Supplier[] };

const VAT_STATUSES = ["registered", "not_registered", "unknown", "pending_verification"] as const;
const SUPPLIER_TYPES = ["registered", "informal", "unknown"] as const;

function EditDialog({
  supplier,
  onClose,
  onSaved,
}: {
  supplier: Supplier;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [vatStatus, setVatStatus] = useState<string>(supplier.vat_status);
  const [supplierType, setSupplierType] = useState<string>(supplier.supplier_type);
  const [tin, setTin] = useState(supplier.tin ?? "");
  const [phone, setPhone] = useState(supplier.phone ?? "");
  const [address, setAddress] = useState(supplier.address ?? "");
  const [contact, setContact] = useState(supplier.contact ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const patch = async (extra: Record<string, unknown>, successNote: string) => {
    setError(null);
    setSavedNote(null);
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        vat_status: vatStatus,
        supplier_type: supplierType,
        tin: tin.trim() || null,
        phone: phone.trim() || null,
        address: address.trim() || null,
        contact: contact.trim() || null,
        ...extra,
      };
      await api(`/api/suppliers/${supplier.id}`, { method: "PATCH", body: JSON.stringify(body) });
      setSavedNote(successNote);
      onSaved();
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">{supplier.name}</DialogTitle>
          <DialogDescription>
            Supplier master data. Changes are restricted to finance, accountant and admin.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label className="text-xs">VAT status</Label>
            <Select value={vatStatus} onValueChange={setVatStatus}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {VAT_STATUSES.map((v) => (
                  <SelectItem key={v} value={v}>{VAT_STATUS_LABELS[v]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Supplier type</Label>
            <Select value={supplierType} onValueChange={setSupplierType}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SUPPLIER_TYPES.map((v) => (
                  <SelectItem key={v} value={v}>{SUPPLIER_TYPE_LABELS[v]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="sup-tin">TIN</Label>
            <Input id="sup-tin" value={tin} onChange={(e) => setTin(e.target.value)} placeholder="e.g. C0012345678-1" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs" htmlFor="sup-phone">Phone</Label>
            <Input id="sup-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs" htmlFor="sup-address">Address</Label>
            <Input id="sup-address" value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-xs" htmlFor="sup-contact">Contact person</Label>
            <Input id="sup-contact" value={contact} onChange={(e) => setContact(e.target.value)} />
          </div>
        </div>
        {error ? <ErrorBanner message={error} /> : null}
        {savedNote ? <OkNote>{savedNote}</OkNote> : null}
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button onClick={() => patch({}, "Supplier updated.")} disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Save changes
          </Button>
          {!supplier.verified ? (
            <Button
              variant="outline"
              className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
              disabled={busy}
              onClick={() => patch({ verify: true }, "Supplier updated and marked verified.")}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Save &amp; mark verified
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function SuppliersTab({ user }: { user: SessionUser }) {
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ key: string; suppliers: Supplier[] } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [editing, setEditing] = useState<Supplier | null>(null);

  const canEdit = user.role === "finance" || user.role === "accountant" || user.role === "admin";

  const requestKey = `${query}|${reloadTick}`;
  const suppliers = result && result.key === requestKey ? result.suppliers : [];
  const loading = result === null || result.key !== requestKey;
  const visibleError = error && error.key === requestKey ? error.message : null;

  useEffect(() => {
    let cancelled = false;
    const key = requestKey;
    api<SuppliersResponse>(`/api/suppliers?query=${encodeURIComponent(query)}`)
      .then((d) => {
        if (!cancelled) {
          setResult({ key, suppliers: d.suppliers });
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError({ key, message: errMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [query, reloadTick, requestKey]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setQuery(queryInput);
  };

  return (
    <div className="space-y-3">
      <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-2">
        <Input
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          placeholder="Search suppliers by name / TIN / phone"
          className="w-72"
        />
        <Button type="submit" variant="outline" size="sm" className="gap-1">
          <Search className="h-3.5 w-3.5" />
          Search
        </Button>
        {query ? (
          <span className="text-xs text-zinc-400">
            Results for “{query}” · {suppliers.length} match{suppliers.length === 1 ? "" : "es"}
          </span>
        ) : (
          <span className="text-xs text-zinc-400">Showing all suppliers</span>
        )}
      </form>

      {visibleError ? <ErrorBanner message={visibleError} /> : null}

      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Supplier</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>VAT status</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>TIN</TableHead>
              <TableHead>Verified</TableHead>
              {canEdit ? <TableHead></TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-sm text-zinc-400">
                  Loading suppliers…
                </TableCell>
              </TableRow>
            ) : suppliers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-sm text-zinc-400">
                  No suppliers match this search.
                </TableCell>
              </TableRow>
            ) : (
              suppliers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="max-w-[220px]">
                    <div className="truncate font-medium text-zinc-800" title={s.name}>{s.name}</div>
                    {s.trading_name ? (
                      <div className="truncate text-[11px] text-zinc-400" title={s.trading_name}>
                        trading as {s.trading_name}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell><StatusChip value={s.supplier_type} map={SUPPLIER_TYPE_LABELS} /></TableCell>
                  <TableCell><StatusChip value={s.vat_status} map={VAT_STATUS_LABELS} /></TableCell>
                  <TableCell className="whitespace-nowrap text-zinc-600">{s.phone ?? <span className="text-zinc-300">—</span>}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs text-zinc-600">{s.tin ?? <span className="text-zinc-300">—</span>}</TableCell>
                  <TableCell>
                    {s.verified ? (
                      <Badge variant="outline" className="border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[11px] font-normal text-emerald-700">
                        Verified
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-zinc-200 bg-zinc-50 px-1.5 py-0 text-[11px] font-normal text-zinc-500">
                        Unverified
                      </Badge>
                    )}
                  </TableCell>
                  {canEdit ? (
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" onClick={() => setEditing(s)}>
                        Edit
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {editing ? (
        <EditDialog
          supplier={editing}
          onClose={() => setEditing(null)}
          onSaved={() => setReloadTick((t) => t + 1)}
        />
      ) : null}
    </div>
  );
}
