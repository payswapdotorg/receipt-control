"use client";

/** Receipt ledger tab — filterable register of every transaction with CSV export. */

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { Download, Search } from "lucide-react";
import { api } from "@/lib/client-api";
import type { Meta } from "@/lib/types";
import {
  currentMonth,
  downloadBlob,
  EVIDENCE_LABELS,
  EVIDENCE_TYPES,
  errMessage,
  ErrorBanner,
  EvidenceChip,
  ExpensesPage,
  FINANCE_LABELS,
  formatGhs,
  OPERATIONAL_LABELS,
  PHYSICAL_LABELS,
  QUEUE_LABELS,
  QUEUES,
  StatusChip,
  TAX_LABELS,
  truncate,
} from "./finance-shared";

type Filters = {
  queue: string;
  project_id: string;
  supplier_id: string;
  evidence_type: string;
  operational_status: string;
  finance_status: string;
  tax_status: string;
  physical_status: string;
  q: string;
};

const EMPTY_FILTERS: Filters = {
  queue: "all",
  project_id: "all",
  supplier_id: "all",
  evidence_type: "all",
  operational_status: "all",
  finance_status: "all",
  tax_status: "all",
  physical_status: "all",
  q: "",
};

const PAGE_SIZE = 25;

function FilterSelect({
  value,
  onChange,
  placeholder,
  options,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <Select value={value || "all"} onValueChange={onChange}>
      <SelectTrigger className={className ?? "w-[150px]"}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All {placeholder.toLowerCase()}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function LedgerTab({
  meta,
  month,
  refreshKey,
  onOpen,
}: {
  meta: Meta | null;
  month?: string;
  refreshKey: number;
  onOpen: (id: string) => void;
}) {
  const [monthState, setMonthState] = useState(month ?? currentMonth());
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [qInput, setQInput] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ key: string; data: ExpensesPage } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    p.set("month", monthState);
    if (filters.queue !== "all") p.set("queue", filters.queue);
    if (filters.project_id !== "all") p.set("project_id", filters.project_id);
    if (filters.supplier_id !== "all") p.set("supplier_id", filters.supplier_id);
    if (filters.evidence_type !== "all") p.set("evidence_type", filters.evidence_type);
    if (filters.operational_status !== "all") p.set("operational_status", filters.operational_status);
    if (filters.finance_status !== "all") p.set("finance_status", filters.finance_status);
    if (filters.tax_status !== "all") p.set("tax_status", filters.tax_status);
    if (filters.physical_status !== "all") p.set("physical_status", filters.physical_status);
    if (filters.q.trim()) p.set("q", filters.q.trim());
    return p.toString();
  }, [monthState, filters]);

  useEffect(() => {
    let cancelled = false;
    const key = `${query}|${page}|${refreshKey}`;
    api<ExpensesPage>(`/api/expenses?${query}&page=${page}&pageSize=${PAGE_SIZE}`)
      .then((d) => {
        if (!cancelled) {
          setResult({ key, data: d });
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError({ key, message: errMessage(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [query, page, refreshKey]);

  const rows = result && result.key === `${query}|${page}|${refreshKey}` ? result.data : null;
  const loading = !rows;
  const visibleError = error && error.key === `${query}|${page}|${refreshKey}` ? error.message : null;
  const totalPages = rows ? Math.max(1, Math.ceil(rows.total / PAGE_SIZE)) : 1;

  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/ledger?month=${encodeURIComponent(monthState)}&format=csv`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} exporting ledger CSV`);
      downloadBlob(await res.blob(), `receipt-ledger-${monthState}.csv`);
    } catch (e: unknown) {
      setError({ key: `${query}|${page}|${refreshKey}`, message: errMessage(e) });
    } finally {
      setExporting(false);
    }
  };

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setFilters((f) => ({ ...f, q: qInput }));
  };

  const setFilter = (key: keyof Filters) => (v: string) => {
    setPage(1);
    setFilters((f) => ({ ...f, [key]: v }));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="month"
          value={monthState}
          onChange={(e) => {
            setPage(1);
            setMonthState(e.target.value);
          }}
          className="w-40"
          aria-label="Month"
        />
        <FilterSelect
          value={filters.queue}
          onChange={setFilter("queue")}
          placeholder="Queue"
          options={QUEUES.map((q) => ({ value: q, label: QUEUE_LABELS[q] }))}
        />
        <FilterSelect
          value={filters.project_id}
          onChange={setFilter("project_id")}
          placeholder="Project"
          options={(meta?.projects ?? []).map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` }))}
        />
        <FilterSelect
          value={filters.supplier_id}
          onChange={setFilter("supplier_id")}
          placeholder="Supplier"
          options={(meta?.suppliers ?? []).map((s) => ({ value: s.id, label: s.name }))}
        />
        <FilterSelect
          value={filters.evidence_type}
          onChange={setFilter("evidence_type")}
          placeholder="Evidence"
          options={EVIDENCE_TYPES.map((t) => ({ value: t, label: EVIDENCE_LABELS[t] }))}
        />
        <FilterSelect
          value={filters.operational_status}
          onChange={setFilter("operational_status")}
          placeholder="Operational"
          options={Object.entries(OPERATIONAL_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          value={filters.finance_status}
          onChange={setFilter("finance_status")}
          placeholder="Finance"
          options={Object.entries(FINANCE_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          value={filters.tax_status}
          onChange={setFilter("tax_status")}
          placeholder="Tax"
          options={Object.entries(TAX_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <FilterSelect
          value={filters.physical_status}
          onChange={setFilter("physical_status")}
          placeholder="Physical"
          options={Object.entries(PHYSICAL_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <form onSubmit={submitSearch} className="flex items-center gap-1">
          <Input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            placeholder="ID / supplier / description"
            className="w-56"
          />
          <Button type="submit" variant="outline" size="sm" className="gap-1">
            <Search className="h-3.5 w-3.5" />
            Search
          </Button>
        </form>
        <Button
          variant="outline"
          size="sm"
          onClick={exportCsv}
          disabled={exporting}
          className="gap-1"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>
      </div>

      {visibleError ? <ErrorBanner message={visibleError} /> : null}

      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Internal ID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Project</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Evidence</TableHead>
              <TableHead>Operational</TableHead>
              <TableHead>Finance</TableHead>
              <TableHead>Tax</TableHead>
              <TableHead>Physical</TableHead>
              <TableHead>Worker</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !rows ? (
              <TableRow>
                <TableCell colSpan={13} className="py-8 text-center text-sm text-zinc-400">
                  Loading ledger…
                </TableCell>
              </TableRow>
            ) : rows && rows.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={13} className="py-8 text-center text-sm text-zinc-400">
                  No transactions match these filters.
                </TableCell>
              </TableRow>
            ) : (
              rows?.rows.map((r) => (
                <TableRow
                  key={r.id}
                  className="cursor-pointer"
                  onClick={() => onOpen(r.id)}
                  title="Open transaction detail"
                >
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {r.internal_id}
                    {r.voided ? (
                      <span className="ml-1 rounded bg-rose-100 px-1 text-[10px] font-semibold text-rose-700">
                        VOID
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{r.transaction_date.slice(0, 10)}</TableCell>
                  <TableCell className="max-w-[160px] truncate" title={r.supplier_display ?? undefined}>
                    {r.supplier_display ?? r.supplier_name ?? <span className="text-zinc-300">—</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{r.project_code ?? <span className="text-zinc-300">—</span>}</TableCell>
                  <TableCell className="whitespace-nowrap">{r.category_code ?? <span className="text-zinc-300">—</span>}</TableCell>
                  <TableCell className="max-w-[220px] truncate text-zinc-600" title={r.description}>
                    {truncate(r.description)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatGhs(r.amount)}
                  </TableCell>
                  <TableCell><EvidenceChip value={r.evidence_type} /></TableCell>
                  <TableCell><StatusChip value={r.operational_status} map={OPERATIONAL_LABELS} /></TableCell>
                  <TableCell><StatusChip value={r.finance_status} map={FINANCE_LABELS} /></TableCell>
                  <TableCell><StatusChip value={r.tax_status} map={TAX_LABELS} /></TableCell>
                  <TableCell><StatusChip value={r.physical_status} map={PHYSICAL_LABELS} /></TableCell>
                  <TableCell className="max-w-[120px] truncate" title={r.worker_name ?? undefined}>
                    {r.worker_name ?? <span className="text-zinc-300">—</span>}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <div className="flex items-center justify-between text-sm text-zinc-500">
        <span>
          {rows ? `${rows.total} transaction${rows.total === 1 ? "" : "s"} · page ${rows.page} of ${totalPages}` : "…"}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!rows || page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
