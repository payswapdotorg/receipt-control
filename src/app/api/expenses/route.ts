import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, requireUser } from "@/lib/auth";
import { createExpense, listExpenses, toCsv, validateExpenseInput, type ExpenseInput } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Central receipt ledger query. Workers are always scoped to their own
 * submissions; every other role sees the whole company.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const sp = req.nextUrl.searchParams;
    const filters = {
      month: sp.get("month") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      queue: sp.get("queue") ?? undefined,
      project_id: sp.get("project_id") ?? undefined,
      supplier_id: sp.get("supplier_id") ?? undefined,
      worker_id: sp.get("worker_id") ?? undefined,
      category_id: sp.get("category_id") ?? undefined,
      evidence_type: sp.get("evidence_type") ?? undefined,
      tax_status: sp.get("tax_status") ?? undefined,
      physical_status: sp.get("physical_status") ?? undefined,
      finance_status: sp.get("finance_status") ?? undefined,
      operational_status: sp.get("operational_status") ?? undefined,
      q: sp.get("q") ?? undefined,
      page: Number(sp.get("page") ?? 1) || 1,
      pageSize: Number(sp.get("pageSize") ?? 50) || 50,
      mine: sp.get("mine") === "1",
    };
    const result = await listExpenses(user, filters);
    if (sp.get("format") === "csv") {
      return new NextResponse(toCsv(result.rows), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="receipt-ledger.csv"` },
      });
    }
    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * Register an expenditure. The internal transaction ID may be generated on the
 * worker's device while offline; the server accepts a well-formed client ID or
 * assigns one. Idempotency keys make offline retries safe.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json().catch(() => ({}))) as Partial<ExpenseInput>;
    const input = validateExpenseInput(body);
    const source = req.headers.get("x-rc-source") === "sync" ? "sync" : "pwa";
    const { expense, warnings } = await createExpense(user, input, source);
    return NextResponse.json({ expense, warnings }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
