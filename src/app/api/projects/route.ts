import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const rows = await q(
      `select p.*, u.name as manager_name,
        (select count(*)::int from expenses e where e.project_id = p.id and not e.voided) as expense_count,
        (select coalesce(sum(e.amount),0)::text from expenses e where e.project_id = p.id and not e.voided) as expense_total
       from projects p left join users u on u.id = p.manager_id
       where p.company_id = $1 order by p.code`,
      [user.company_id],
    );
    return NextResponse.json({ projects: rows });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"), ["admin"]);
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (!b.code || !b.name) throw new HttpError(400, "code and name are required");
    const dupe = await q(`select id from projects where company_id = $1 and code = $2`, [user.company_id, b.code]);
    if (dupe.length > 0) throw new HttpError(409, "A project with this code already exists");
    const rows = await q(
      `insert into projects (company_id, code, name, description, manager_id, company_wide)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [user.company_id, b.code, b.name, (b.description as string) ?? null, (b.manager_id as string) ?? null, Boolean(b.company_wide)],
    );
    await audit(user.company_id, null, user.id, "project.created", { code: b.code, name: b.name });
    return NextResponse.json({ project: rows[0] }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
