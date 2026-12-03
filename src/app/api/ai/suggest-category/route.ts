import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { suggestCategory } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Suggest an accounting category + project cost-code association. Suggestion only, with provenance. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"), ["supervisor", "finance", "accountant", "admin"]);
    const body = (await req.json().catch(() => ({}))) as { expense_id?: string };
    if (!body.expense_id) throw new HttpError(400, "expense_id is required");
    const rows = await q(`select id, description from expenses where id = $1 and company_id = $2`, [body.expense_id, user.company_id]);
    if (rows.length === 0) throw new HttpError(404, "Transaction not found");
    const cats = await q<{ code: string; name: string }>(
      `select code, name from expense_categories where company_id = $1 and active order by code`,
      [user.company_id],
    );
    const result = await suggestCategory(rows[0].description, cats);
    const stored = await q(
      `insert into ai_suggestions (expense_id, kind, payload, confidence, model, note)
       values ($1,'classification',$2::jsonb,$3,$4,$5) returning id`,
      [
        body.expense_id,
        JSON.stringify(result.ok ? result.data : { error: result.error }),
        result.ok ? result.data.confidence : 0,
        result.ok ? result.model : "none",
        result.ok ? result.data.reason : result.error,
      ],
    );
    await audit(user.company_id, body.expense_id, user.id, "ai.classification_suggested", { ok: result.ok });
    return NextResponse.json({
      suggestion_id: stored[0].id,
      ok: result.ok,
      model: result.ok ? result.model : "none",
      suggestion: result.ok ? result.data : null,
      error: result.ok ? null : result.error,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
