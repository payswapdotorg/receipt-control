import { NextRequest, NextResponse } from "next/server";
import { createSession, errorResponse, verifyPassword, HttpError } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
    if (!body.email || !body.password) throw new HttpError(400, "email and password are required");
    const rows = await q(
      `select u.*, c.name as company_name, c.currency, c.retention_years
       from users u join companies c on c.id = u.company_id
       where lower(u.email) = lower($1) and u.active`,
      [body.email],
    );
    const user = rows[0];
    if (!user || !verifyPassword(body.password, user.password_hash)) {
      throw new HttpError(401, "Invalid email or password");
    }
    const token = await createSession(
      user.id,
      req.headers.get("x-forwarded-for") ?? undefined,
      req.headers.get("user-agent") ?? undefined,
    );
    return NextResponse.json({
      user: {
        id: user.id, company_id: user.company_id, email: user.email, name: user.name,
        role: user.role, company_name: user.company_name, currency: user.currency,
        retention_years: user.retention_years,
      },
      token, // bearer token usable by the PWA sync layer and MCP clients
    });
  } catch (err) {
    return errorResponse(err);
  }
}
