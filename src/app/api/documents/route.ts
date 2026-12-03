import { NextRequest, NextResponse } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { addDocument } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Upload an evidence document (multipart). Originals are preserved, hashed (SHA-256), never overwritten. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "multipart field 'file' is required");
    const expenseId = String(form.get("expense_id") ?? "");
    const docType = String(form.get("doc_type") ?? "other");
    const origin = String(form.get("origin") ?? "unknown");
    const comments = form.get("comments") ? String(form.get("comments")) : undefined;

    const exp = await q(`select worker_id, operational_status from expenses where id = $1 and company_id = $2`, [expenseId, user.company_id]);
    if (exp.length === 0) throw new HttpError(404, "Transaction not found");
    if (user.role === "worker") {
      if (exp[0].worker_id !== user.id) throw new HttpError(403, "Workers may only attach evidence to their own submissions");
      if (exp[0].finance_status === "approved") throw new HttpError(400, "This transaction is already finance-approved; contact finance to amend evidence");
    }
    const result = await addDocument(user, expenseId, file, docType, origin, comments);
    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
