import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser(req.headers.get("authorization"), ["finance", "accountant", "admin"]);
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const fields: string[] = [];
    const values: unknown[] = [];
    for (const [key, col] of [
      ["name", "name"], ["trading_name", "trading_name"], ["supplier_type", "supplier_type"],
      ["address", "address"], ["phone", "phone"], ["tin", "tin"], ["vat_status", "vat_status"],
      ["contact", "contact"], ["id_info", "id_info"],
    ] as const) {
      if (b[key] !== undefined) {
        if (key === "supplier_type" && !["registered", "informal", "unknown"].includes(b[key] as string)) throw new HttpError(400, "invalid supplier_type");
        if (key === "vat_status" && !["registered", "not_registered", "unknown", "pending_verification"].includes(b[key] as string)) throw new HttpError(400, "invalid vat_status");
        values.push(b[key]);
        fields.push(`${col} = $${values.length}`);
      }
    }
    if (b.verify === true) {
      values.push(user.id);
      fields.push(`verified = true, verified_by = $${values.length}, verified_at = now()`);
    }
    if (fields.length === 0) throw new HttpError(400, "No editable fields supplied");
    values.push(id, user.company_id);
    const rows = await q(
      `update suppliers set ${fields.join(", ")}, updated_at = now() where id = $${values.length - 1} and company_id = $${values.length} returning *`,
      values,
    );
    if (rows.length === 0) throw new HttpError(404, "Supplier not found");
    await audit(user.company_id, null, user.id, "supplier.updated", { supplier_id: id, fields: Object.keys(b) });
    return NextResponse.json({ supplier: rows[0] });
  } catch (err) {
    return errorResponse(err);
  }
}
