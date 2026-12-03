import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { q, sql } from "./db";
import { newToken, sha256Hex } from "./ids";

export type Role = "worker" | "supervisor" | "finance" | "accountant" | "admin";

export type SessionUser = {
  id: string;
  company_id: string;
  email: string;
  name: string;
  role: Role;
  company_name: string;
  currency: string;
  retention_years: number;
};

const SESSION_COOKIE = "rc_session";
const SESSION_DAYS = 30;

/* ------------------------------- passwords ------------------------------- */

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

/* -------------------------------- sessions ------------------------------- */

export async function createSession(userId: string, ip?: string, ua?: string): Promise<string> {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await q(
    `insert into sessions (user_id, token_hash, expires_at, ip, user_agent) values ($1, $2, $3, $4, $5)`,
    [userId, sha256Hex(token), expires.toISOString(), ip ?? null, ua?.slice(0, 200) ?? null],
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires,
    path: "/",
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await q(`delete from sessions where token_hash = $1`, [sha256Hex(token)]);
  }
  jar.delete(SESSION_COOKIE);
}

/**
 * Resolve the authenticated user from the session cookie or a bearer token.
 * Bearer tokens are either session tokens or MCP API keys (mcp_keys table).
 */
export async function authUser(bearer?: string | null): Promise<SessionUser | null> {
  let token: string | undefined;
  if (bearer) token = bearer.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    const jar = await cookies();
    token = jar.get(SESSION_COOKIE)?.value;
  }
  if (!token) return null;
  const hash = sha256Hex(token);

  const bySession = await q<SessionUser>(
    `select u.id, u.company_id, u.email, u.name, u.role, c.name as company_name,
            c.currency, c.retention_years
     from sessions s
     join users u on u.id = s.user_id and u.active
     join companies c on c.id = u.company_id
     where s.token_hash = $1 and s.expires_at > now()
     limit 1`,
    [hash],
  );
  if (bySession.length > 0) return bySession[0];

  const byKey = await q<SessionUser>(
    `select u.id, u.company_id, u.email, u.name, u.role, c.name as company_name,
            c.currency, c.retention_years
     from mcp_keys k
     join users u on u.id = k.user_id and u.active
     join companies c on c.id = u.company_id
     where k.key_hash = $1 and not k.revoked
     limit 1`,
    [hash],
  );
  if (byKey.length > 0) {
    await q(`update mcp_keys set last_used_at = now() where key_hash = $1`, [hash]);
    return byKey[0];
  }
  return null;
}

/* --------------------------------- guards -------------------------------- */

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requireUser(bearer?: string | null, roles?: Role[]): Promise<SessionUser> {
  const user = await authUser(bearer);
  if (!user) throw new HttpError(401, "Authentication required");
  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    throw new HttpError(403, `Role "${user.role}" is not permitted for this operation`);
  }
  return user;
}

export function errorResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[api] unhandled:", err);
  return NextResponse.json({ error: "Internal error", message: (err as Error)?.message }, { status: 500 });
}

/* --------------------------------- audit --------------------------------- */

export async function audit(
  companyId: string,
  expenseId: string | null,
  actorId: string | null,
  action: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await q(
    `insert into audit_events (company_id, expense_id, actor_id, action, details)
     values ($1, $2, $3, $4, $5::jsonb)`,
    [companyId, expenseId, actorId, action, JSON.stringify(details)],
  );
}
