import { NextRequest, NextResponse } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { sha256Hex } from "@/lib/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** MCP API keys for the ZCode Receipt Control plugin. Plaintext is shown once. */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"), ["admin", "finance"]);
    const rows = await q(
      `select k.id, k.label, k.created_at, k.last_used_at, k.revoked, u.name as user_name
       from mcp_keys k join users u on u.id = k.user_id
       where k.company_id = $1 order by k.created_at desc`,
      [user.company_id],
    );
    return NextResponse.json({ keys: rows });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"), ["admin", "finance"]);
    const body = (await req.json().catch(() => ({}))) as { label?: string };
    const token = `rcmcp_${sha256Hex(`${user.id}:${Date.now()}:${Math.random()}`).slice(0, 40)}`;
    const rows = await q(
      `insert into mcp_keys (user_id, company_id, key_hash, label) values ($1,$2,$3,$4) returning id, created_at`,
      [user.id, user.company_id, sha256Hex(token), body.label ?? "ZCode plugin"],
    );
    await q(`insert into audit_events (company_id, expense_id, actor_id, action, details) values ($1,null,$2,'mcp_key.created',$3::jsonb)`,
      [user.company_id, user.id, JSON.stringify({ label: body.label ?? "ZCode plugin" })]);
    return NextResponse.json({
      key: token,
      note: "Store this key now - it is shown only once. The plugin uses it against the same backend API.",
      id: rows[0].id,
    }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
