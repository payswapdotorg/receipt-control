import { NextRequest, NextResponse } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { getExpenseOr404 } from "@/lib/services";
import { coverSheetHtml, voucherHtml } from "@/lib/print";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Printable documents: kind = "voucher" (internal petty cash voucher) or
 * "cover-sheet" (physical filing cover sheet). Browser print produces the PDF.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; kind: string }> }) {
  try {
    const { id, kind } = await params;
    const user = await requireUser(req.headers.get("authorization"));
    const expense = await getExpenseOr404(user, id);
    if (user.role === "worker" && expense.worker_id !== user.id) {
      throw new HttpError(403, "Workers may only print documents for their own submissions");
    }
    if (kind === "cover-sheet" && user.role === "worker") {
      throw new HttpError(403, "Cover sheets are issued by finance");
    }
    const appUrl = process.env.APP_URL ?? req.nextUrl.origin;
    const company = { name: user.company_name, currency: user.currency };
    if (kind === "voucher") {
      return new NextResponse(await voucherHtml(company, expense, appUrl), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    if (kind === "cover-sheet") {
      return new NextResponse(await coverSheetHtml(company, expense, expense.documents ?? [], appUrl), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    throw new HttpError(400, 'kind must be "voucher" or "cover-sheet"');
  } catch (err) {
    return errorResponse(err);
  }
}
