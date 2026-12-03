import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { amendExpense, getExpenseOr404, type ExpenseInput } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Full transaction detail: documents, approval history, tax assessment, AI suggestions. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser(req.headers.get("authorization"));
    const expense = await getExpenseOr404(user, id);
    if (user.role === "worker" && expense.worker_id !== user.id) {
      throw new HttpError(403, "Workers may only view their own submissions");
    }
    return NextResponse.json({ expense });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Amendment. Original evidence is preserved; every change is audited with a reason. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json().catch(() => ({}))) as Partial<ExpenseInput> & { amendment_reason?: string };
    const reason = body.amendment_reason ?? "";
    delete (body as Record<string, unknown>).amendment_reason;
    const expense = await amendExpense(user, id, body, reason);
    return NextResponse.json({ expense });
  } catch (err) {
    return errorResponse(err);
  }
}
