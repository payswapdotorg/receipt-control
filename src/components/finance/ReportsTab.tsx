"use client";

/** Reports tab — exception registers with CSV download and the month audit pack (ZIP). */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Archive, Download, FileText, Loader2 } from "lucide-react";
import JSZip from "jszip";
import {
  currentMonth,
  downloadBlob,
  errMessage,
  ErrorBanner,
  ExceptionReportData,
  fetchTextFile,
  formatDateTime,
  formatGhs,
  type AuditPackManifest,
} from "./finance-shared";

const REPORTS: { kind: string; label: string }[] = [
  { kind: "missing_invoice", label: "Missing invoices" },
  { kind: "missing_originals", label: "Missing physical originals" },
  { kind: "unverified", label: "Unverified documents" },
  { kind: "incomplete", label: "Incomplete receipts" },
  { kind: "petty_cash", label: "Petty cash expenditure" },
  { kind: "by_project", label: "By project" },
  { kind: "by_supplier", label: "By supplier" },
  { kind: "by_category", label: "By category" },
];

/** CSV download for one exception register. */
async function downloadExceptionCsv(month: string, kind: string) {
  const res = await fetch(
    `/api/reports/exceptions/${kind}?month=${encodeURIComponent(month)}&format=csv`,
    { credentials: "include" },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status} — exceptions/${kind} CSV`);
  downloadBlob(await res.blob(), `exceptions-${kind}-${month}.csv`);
}

function renderCell(key: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if ((key === "amount" || key === "total") && (typeof value === "string" || typeof value === "number")) {
    return formatGhs(value);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return value.slice(0, 10);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

function ReportTable({ report, month }: { report: ExceptionReportData; month: string }) {
  const [csvError, setCsvError] = useState<string | null>(null);
  const rows = report.rows ?? [];
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  const exportCsv = async () => {
    setCsvError(null);
    try {
      await downloadExceptionCsv(month, report.kind);
    } catch (e: unknown) {
      setCsvError(errMessage(e));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-sm font-semibold text-zinc-700">
              {REPORTS.find((r) => r.kind === report.kind)?.label ?? report.kind}
            </CardTitle>
            <CardDescription className="text-xs">
              {report.month} · {report.count ?? rows.length} row{(report.count ?? rows.length) === 1 ? "" : "s"}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv} className="gap-1">
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
        </div>
        {csvError ? <ErrorBanner message={csvError} /> : null}
      </CardHeader>
      <CardContent className="px-0">
        {rows.length === 0 ? (
          <p className="px-6 pb-4 text-sm text-emerald-700">Nothing to report for {report.month}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-zinc-50/60 text-left text-[11px] uppercase tracking-wide text-zinc-400">
                  {columns.map((c) => (
                    <th key={c} className="whitespace-nowrap px-3 py-2 font-medium">
                      {c.replace(/_/g, " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className="border-b border-zinc-100 last:border-0 hover:bg-zinc-50/60">
                    {columns.map((c) => (
                      <td key={c} className="max-w-[280px] truncate px-3 py-2 text-zinc-700" title={renderCell(c, row[c])}>
                        {renderCell(c, row[c])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function buildReadme(manifest: AuditPackManifest, origin: string): string {
  const files = manifest.files ?? {};
  const docs = files.documents ?? [];
  const vouchers = files.vouchers ?? [];
  const counts = manifest.counts ?? {};
  const note = files.note ?? manifest.note ?? "";
  const lines: string[] = [
    "RECEIPT & EXPENSE CONTROL — AUDIT PACK",
    "======================================",
    "",
    `Company: ${manifest.company}`,
    `Month: ${manifest.month}`,
    `Manifest generated: ${formatDateTime(manifest.generated_at)}`,
    `Ledger rows: ${counts.ledger_rows ?? "n/a"}`,
    `Documents: ${counts.documents ?? "n/a"}`,
    `Petty cash vouchers: ${counts.petty_cash_vouchers ?? "n/a"}`,
    "",
    "CONTENTS",
    "  audit-pack.json            full manifest: summary, counts, document hashes",
    "  ledger.csv                 complete transaction register for the month",
    "  exceptions/*.csv           exception registers (invoices, originals, unverified, ...)",
    "",
    "SUPPORTING ORIGINALS (photos / PDFs)",
    "  Originals are NOT embedded in this ZIP. They must be retrieved via the authenticated",
    "  download links below by an authorised user (cookies/session required):",
    "",
  ];
  if (docs.length === 0) {
    lines.push("  (no document downloads registered for this month)");
  } else {
    for (const d of docs) {
      lines.push(`  ${origin}${d.download_url}  —  ${d.original_filename ?? d.path} (sha256 ${d.sha256})`);
    }
  }
  lines.push("", "VOUCHERS (printable HTML, authenticated)");
  if (vouchers.length === 0) {
    lines.push("  (no vouchers registered for this month)");
  } else {
    for (const v of vouchers) {
      lines.push(`  ${origin}${v.print_url}  —  ${v.path}`);
    }
  }
  if (note) {
    lines.push("", "NOTE", `  ${note}`);
  }
  lines.push("", "Retention: records are retained per company policy and Ghana Act 915 s.27; nothing is deleted.");
  return lines.join("\n");
}

type PackResult = { fileCount: number; bytes: number; counts: Record<string, number>; generatedAt: string };

export default function ReportsTab() {
  const [month, setMonth] = useState<string>(currentMonth());
  const [report, setReport] = useState<{ key: string; data: ExceptionReportData } | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [packBusy, setPackBusy] = useState(false);
  const [packError, setPackError] = useState<string | null>(null);
  const [pack, setPack] = useState<PackResult | null>(null);

  // The report belongs to a specific month+kind; changing the month hides it.
  const visibleReport = report && report.key === `${month}|${report.data.kind}` ? report.data : null;

  const openReport = async (kind: string) => {
    setError(null);
    setReport(null);
    setReportLoading(true);
    try {
      const d = await fetch(
        `/api/reports/exceptions/${kind}?month=${encodeURIComponent(month)}`,
        { credentials: "include" },
      );
      if (!d.ok) {
        const text = await d.text();
        throw new Error(text || `HTTP ${d.status} — exceptions/${kind}`);
      }
      setReport({ key: `${month}|${kind}`, data: (await d.json()) as ExceptionReportData });
    } catch (e: unknown) {
      setError(errMessage(e));
    } finally {
      setReportLoading(false);
    }
  };

  const generatePack = async () => {
    setPackBusy(true);
    setPackError(null);
    setPack(null);
    try {
      const manifestRes = await fetch(`/api/reports/audit-pack?month=${encodeURIComponent(month)}`, {
        credentials: "include",
      });
      if (!manifestRes.ok) throw new Error(`HTTP ${manifestRes.status} — audit-pack manifest`);
      const manifest = (await manifestRes.json()) as AuditPackManifest;

      const zip = new JSZip();
      zip.file("audit-pack.json", JSON.stringify(manifest, null, 2));
      zip.file("ledger.csv", await fetchTextFile(`/api/reports/ledger?month=${encodeURIComponent(month)}&format=csv`));
      for (const r of REPORTS) {
        zip.file(
          `exceptions/${r.kind}.csv`,
          await fetchTextFile(
            `/api/reports/exceptions/${r.kind}?month=${encodeURIComponent(month)}&format=csv`,
          ),
        );
      }
      zip.file("README.txt", buildReadme(manifest, window.location.origin));

      const blob = await zip.generateAsync({ type: "blob" });
      downloadBlob(blob, `receipt-control-audit-pack-${month}.zip`);
      setPack({
        fileCount: 2 + REPORTS.length + 1, // json + ledger + exceptions + readme
        bytes: blob.size,
        counts: manifest.counts ?? {},
        generatedAt: manifest.generated_at,
      });
    } catch (e: unknown) {
      setPackError(errMessage(e));
    } finally {
      setPackBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          Month
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />
        </label>
      </div>

      {error ? <ErrorBanner message={error} /> : null}
      {packError ? <ErrorBanner message={packError} onDismiss={() => setPackError(null)} /> : null}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold text-zinc-700">Exception reports</CardTitle>
          <CardDescription className="text-xs">
            Click a register to view it; every register can be downloaded as CSV.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {REPORTS.map((r) => (
            <Button
              key={r.kind}
              variant="outline"
              size="sm"
              onClick={() => openReport(r.kind)}
              disabled={reportLoading}
              className={visibleReport?.kind === r.kind ? "border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800" : ""}
            >
              {r.label}
            </Button>
          ))}
          {reportLoading ? <Loader2 className="h-4 w-4 animate-spin self-center text-zinc-400" /> : null}
        </CardContent>
      </Card>

      {visibleReport ? <ReportTable report={visibleReport} month={month} /> : null}

      <Separator />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold text-zinc-700">Audit pack</CardTitle>
          <CardDescription className="text-xs">
            Builds a ZIP containing the manifest (audit-pack.json), the full ledger CSV, every exception
            register CSV and a README with authenticated links to the scanned originals. Nothing is deleted
            or exported uncontrolled — downloads require an active session.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button onClick={generatePack} disabled={packBusy} className="gap-1.5">
            {packBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
            {packBusy ? "Building audit pack…" : "Generate audit pack"}
          </Button>
          {pack ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <span className="flex items-center gap-1.5 font-medium">
                <FileText className="h-4 w-4" />
                receipt-control-audit-pack-{month}.zip downloaded ({(pack.bytes / 1024).toFixed(0)} KB, {pack.fileCount} files)
              </span>
              <span>Ledger rows: {pack.counts.ledger_rows ?? "n/a"}</span>
              <span>Documents: {pack.counts.documents ?? "n/a"}</span>
              <span>Petty cash vouchers: {pack.counts.petty_cash_vouchers ?? "n/a"}</span>
              <span className="text-emerald-600">Generated {formatDateTime(pack.generatedAt)}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
