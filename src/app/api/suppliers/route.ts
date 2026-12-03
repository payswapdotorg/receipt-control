import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Supplier search / registry listing. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const query = req.nextUrl.searchParams.get("query")?.trim().toLowerCase() ?? "";
    const rows = await q(
      `select id, name, trading_name, supplier_type, vat_status, address, phone, tin, contact, verified,
              created_at, updated_at
       from suppliers
       where company_id = $1 and ($2 = '' or lower(name) like '%' || $2 || '%' or lower(coalesce(trading_name,'')) like '%' || $2 || '%')
       order by name limit 100`,
      [user.company_id, query],
    );
    return NextResponse.json({ suppliers: rows });
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * Register a supplier. Workers may register informal suppliers with the
 * information reasonably available; finance verifies afterwards. Workers must
 * never be forced to invent missing details.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (!b.name || String(b.name).trim().length < 2) throw new HttpError(400, "Supplier name is required");
    const type = (b.supplier_type as string) ?? "unknown";
    if (!["registered", "informal", "unknown"].includes(type)) throw new HttpError(400, "supplier_type must be registered, informal or unknown");
    const vat = (b.vat_status as string) ?? "unknown";
    if (!["registered", "not_registered", "unknown", "pending_verification"].includes(vat)) {
      throw new HttpError(400, "vat_status must be registered, not_registered, unknown or pending_verification");
    }
    const existing = await q(`select id from suppliers where company_id = $1 and lower(name) = lower($2)`, [user.company_id, String(b.name).trim()]);
    if (existing.length > 0) throw new HttpError(409, "A supplier with this name already exists");
    const rows = await q(
      `insert into suppliers (company_id, name, trading_name, supplier_type, address, phone, tin, vat_status, contact, id_info, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
      [user.company_id, String(b.name).trim(), (b.trading_name as string) ?? null, type, (b.address as string) ?? null,
       (b.phone as string) ?? null, (b.tin as string) ?? null, vat, (b.contact as string) ?? null, (b.id_info as string) ?? null, user.id],
    );
    await audit(user.company_id, null, user.id, "supplier.created", { name: b.name, supplier_type: type, vat_status: vat });
    return NextResponse.json({ supplier: rows[0] }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
