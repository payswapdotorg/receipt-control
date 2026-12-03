import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { ledgerRows, monthOf, reportSummary, toCsv } from "@/lib/services";
import { presignGetUrl } from "@/lib/r2";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROLES = ["finance", "accountant", "admin", "supervisor"];

/**
 * Reporting endpoints:
 *   /api/reports/summary?month=YYYY-MM      dashboard figures
 *   /api/reports/ledger?month=&format=csv   complete receipt ledger (CSV/print-ready)
 *   /api/reports/exceptions/<kind>?month=   missing_invoice | missing_originals | unverified |
 *                                           incomplete | pending_supervisor | pending_finance |
 *                                           vat | petty_cash | by_project | by_supplier | by_category
 *   /api/reports/audit-pack?month=          audit pack manifest (client assembles the ZIP)
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string[] }> }) {
  try {
    const { kind } = await params;
    const user = await requireUser(req.headers.get("authorization"), ROLES);
    const sp = req.nextUrl.searchParams;
    const month = monthOf(sp.get("month") ?? undefined);
    const route = kind.join("/");

    if (route === "summary") {
      return NextResponse.json(await reportSummary(user, month));
    }
    if (route === "ledger") {
      const rows = await ledgerRows(user, month);
      if (sp.get("format") === "csv") {
        await audit(user.company_id, null, user.id, "report.ledger_exported", { month, format: "csv" });
        return new NextResponse(toCsv(rows), {
          headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="receipt-ledger-${month}.csv"` },
        });
      }
      return NextResponse.json({ month, count: rows.length, rows });
    }
    if (kind[0] === "exceptions" && kind[1]) {
      const kindName = kind[1];
      const base = `e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date)`;
      const queries: Record<string, string> = {
        missing_invoice: `and e.supplier_invoice_number is null and e.supplier_receipt_number is null`,
        missing_originals: `and e.physical_status in ('original_expected','missing')`,
        unverified: `and e.tax_status = 'vat_invoice_missing'`,
        incomplete: `and e.evidence_type in ('incomplete_receipt','unclear_receipt')`,
        pending_supervisor: `and e.operational_status = 'pending_supervisor'`,
        pending_finance: `and e.finance_status = 'pending_review'`,
        vat: `and e.tax_status in ('pending_review','vat_invoice_missing','vat_claim_not_eligible','exception_review')`,
        petty_cash: `and e.evidence_type = 'no_receipt'`,
      };
      const groupBys: Record<string, string> = {
        by_project: `select coalesce(p.code,'(company-wide)') as item, count(*)::int as transactions, coalesce(sum(e.amount),0)::text as total from expenses e left join projects p on p.id = e.project_id where ${base} group by 1 order by sum(e.amount) desc`,
        by_supplier: `select coalesce(s.name, e.supplier_name, '(unidentified)') as item, count(*)::int as transactions, coalesce(sum(e.amount),0)::text as total from expenses e left join suppliers s on s.id = e.supplier_id where ${base} group by 1 order by sum(e.amount) desc`,
        by_category: `select coalesce(c.code,'(uncategorized)') as item, count(*)::int as transactions, coalesce(sum(e.amount),0)::text as total from expenses e left join expense_categories c on c.id = e.category_id where ${base} group by 1 order by sum(e.amount) desc`,
      };
      if (groupBys[kindName]) {
        const rows = await q(groupBys[kindName], [user.company_id, `${month}-01`]);
        return NextResponse.json({ month, kind: kindName, rows });
      }
      if (!queries[kindName]) throw new HttpError(400, `Unknown exception report "${kindName}"`);
      const rows = await q(
        `select e.internal_id, e.transaction_date, coalesce(s.name, e.supplier_name, '(unidentified)') as supplier,
                coalesce(p.code, '(company-wide)') as project, e.description, e.amount, e.evidence_type,
                e.operational_status, e.finance_status, e.tax_status, e.physical_status, u.name as worker
         from expenses e
         left join suppliers s on s.id = e.supplier_id
         left join projects p on p.id = e.project_id
         left join users u on u.id = e.worker_id
         where ${base} ${queries[kindName]}
         order by e.transaction_date, e.internal_id`,
        [user.company_id, `${month}-01`],
      );
      if (sp.get("format") === "csv") {
        return new NextResponse(toCsv(rows), {
          headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${kindName}-${month}.csv"` },
        });
      }
      return NextResponse.json({ month, kind: kindName, count: rows.length, rows });
    }
    if (route === "audit-pack") {
      // Manifest for the client-side ZIP builder. Contents reference only real records.
      const [ledger, summary, missingInvoice, missingOriginals, unverified, incomplete, pettyCash, docs, vouchers] = await Promise.all([
        ledgerRows(user, month),
        reportSummary(user, month),
        exceptionRows(user, month, "missing_invoice"),
        exceptionRows(user, month, "missing_originals"),
        exceptionRows(user, month, "unverified"),
        exceptionRows(user, month, "incomplete"),
        exceptionRows(user, month, "petty_cash"),
        q(
          `select d.id, d.doc_type, d.origin, d.original_filename, d.mime_type, d.sha256, e.internal_id
           from documents d join expenses e on e.id = d.expense_id
           where e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date)
           order by e.internal_id, d.uploaded_at`,
          [user.company_id, `${month}-01`],
        ),
        q(
          `select e.id, e.internal_id from expenses e
           where e.company_id = $1 and not e.voided and e.evidence_type = 'no_receipt'
             and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date)`,
          [user.company_id, `${month}-01`],
        ),
      ]);
      await audit(user.company_id, null, user.id, "report.audit_pack_generated", { month });
      return NextResponse.json({
        month,
        generated_at: new Date().toISOString(),
        company: user.company_name,
        summary,
        counts: {
          ledger_rows: ledger.length,
          documents: docs.length,
          petty_cash_vouchers: vouchers.length,
        },
        files: {
          "ledger.csv": { content_csv_rows: ledger.length },
          "exceptions/missing_supplier_invoices.csv": { rows: missingInvoice.length },
          "exceptions/missing_physical_originals.csv": { rows: missingOriginals.length },
          "exceptions/unverified_transactions.csv": { rows: unverified.length },
          "exceptions/incomplete_receipts.csv": { rows: incomplete.length },
          "exceptions/petty_cash_expenditure.csv": { rows: pettyCash.length },
          documents: docs.map((d: Record<string, unknown>) => ({
            path: `evidence/${d.internal_id}/${d.doc_type}-${String(d.id).slice(0, 8)}`,
            original_filename: d.original_filename,
            sha256: d.sha256,
            download_url: `/api/documents/${d.id}/download`,
          })),
          vouchers: vouchers.map((v: Record<string, unknown>) => ({
            path: `vouchers/${v.internal_id}.html`,
            print_url: `/api/expenses/${v.id}/print/voucher`,
          })),
        },
        note: "Assemble the pack client-side (ZIP) or print each register. Folder/filename structure is based on internal transaction IDs.",
      });
    }
    throw new HttpError(404, `Unknown report route "${route}"`);
  } catch (err) {
    return errorResponse(err);
  }
}

async function exceptionRows(user: { company_id: string }, month: string, kindName: string): Promise<number> {
  const queries: Record<string, string> = {
    missing_invoice: `and e.supplier_invoice_number is null and e.supplier_receipt_number is null`,
    missing_originals: `and e.physical_status in ('original_expected','missing')`,
    unverified: `and e.tax_status = 'vat_invoice_missing'`,
    incomplete: `and e.evidence_type in ('incomplete_receipt','unclear_receipt')`,
    petty_cash: `and e.evidence_type = 'no_receipt'`,
  };
  const rows = await q<{ n: number }>(
    `select count(*)::int as n from expenses e where e.company_id = $1 and not e.voided
     and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date) ${queries[kindName] ?? ""}`,
    [user.company_id, `${month}-01`],
  );
  return rows[0]?.n ?? 0;
}
