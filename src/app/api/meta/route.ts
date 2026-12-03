import { NextRequest, NextResponse } from "next/server";
import { errorResponse, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Reference data for forms: projects, categories, suppliers, supervisors, company. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const [projects, categories, suppliers, supervisors] = await Promise.all([
      q(`select id, code, name, status, company_wide from projects where company_id = $1 order by code`, [user.company_id]),
      q(`select id, code, name, account_code from expense_categories where company_id = $1 and active order by code`, [user.company_id]),
      q(`select id, name, supplier_type, vat_status, phone, verified from suppliers where company_id = $1 order by name`, [user.company_id]),
      q(`select id, name, role from users where company_id = $1 and role in ('supervisor','admin') and active order by name`, [user.company_id]),
    ]);
    return NextResponse.json({
      company: { id: user.company_id, name: user.company_name, currency: user.currency, retention_years: user.retention_years },
      projects, categories, suppliers, supervisors,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
