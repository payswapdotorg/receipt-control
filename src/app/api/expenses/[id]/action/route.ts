import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { applyPhysical, applyTax, applyVerify } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Workflow transitions. Operational verification (supervisor), finance review
 * (finance), tax assessment (accountant) and physical filing (finance) are
 * separate, individually-attributed decisions.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "");

    if (action === "verify_operational" || action === "verify_finance") {
      const stage = action === "verify_operational" ? "operational" : "finance";
      const decision = String(body.decision ?? "");
      if (!["approve", "return", "reject"].includes(decision)) throw new HttpError(400, "decision must be approve, return or reject");
      const expense = await applyVerify(user, id, stage, decision as "approve" | "return" | "reject", String(body.comment ?? ""));
      return NextResponse.json({ expense });
    }
    if (action === "tax") {
      const expense = await applyTax(user, id, {
        tax_status: (body.tax_status as string) ?? undefined,
        income_tax_status: (body.income_tax_status as string) ?? undefined,
        vat_invoice_number: (body.vat_invoice_number as string) ?? undefined,
        vat_invoice_date: (body.vat_invoice_date as string) ?? undefined,
        vat_taxable_amount: (body.vat_taxable_amount as number) ?? undefined,
        vat_amount: (body.vat_amount as number) ?? undefined,
        note: String(body.note ?? ""),
      });
      return NextResponse.json({ expense });
    }
    if (action === "physical") {
      const expense = await applyPhysical(user, id, {
        physical_status: String(body.physical_status ?? ""),
        filing_location: (body.filing_location as string) ?? undefined,
        note: (body.note as string) ?? undefined,
      });
      return NextResponse.json({ expense });
    }
    if (action === "void") {
      // Transactions are never deleted: voiding keeps the record + reason.
      const u = await requireUser(req.headers.get("authorization"), ["admin"]);
      const reason = String(body.reason ?? "");
      if (reason.trim().length < 5) throw new HttpError(400, "A void reason is required; records are kept and audited");
      const rows = await q(`update expenses set voided = true, void_reason = $1, updated_by = $2, updated_at = now() where id = $3 and company_id = $4 returning id`, [reason, u.id, id, u.company_id]);
      if (rows.length === 0) throw new HttpError(404, "Transaction not found");
      await audit(u.company_id, id, u.id, "expense.voided", { reason });
      return NextResponse.json({ ok: true });
    }
    if (action === "flag_exception") {
      const u = await requireUser(req.headers.get("authorization"), ["finance", "accountant", "admin"]);
      const note = String(body.note ?? "");
      if (note.trim().length < 5) throw new HttpError(400, "An exception note is required");
      const rows = await q(`update expenses set tax_status = 'exception_review', updated_by = $1, updated_at = now() where id = $2 and company_id = $3 returning id`, [u.id, id, u.company_id]);
      if (rows.length === 0) throw new HttpError(404, "Transaction not found");
      await audit(u.company_id, id, u.id, "expense.flag_exception", { note });
      return NextResponse.json({ ok: true });
    }
    throw new HttpError(400, `Unknown action "${action}"`);
  } catch (err) {
    return errorResponse(err);
  }
}
