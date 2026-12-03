/**
 * Shared DB client for operational scripts (migrate, seed, drills).
 * Picks the right driver from DATABASE_URL:
 *   - Neon host (*.neon.tech)  -> HTTP serverless driver (works on restricted networks)
 *   - any other Postgres URI   -> standard TCP driver (local dev Postgres)
 * Exposes the same q(query, params) shape both callers already use.
 */
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";

function resolveUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const line = readFileSync(new URL("../.env", import.meta.url), "utf8").match(
      /DATABASE_URL[=:]\s*'?([^'\n]+)'?/,
    );
    if (line?.[1] && !line[1].startsWith("file:")) return line[1];
  } catch {
    /* .env optional */
  }
  return undefined;
}

const url = resolveUrl();
if (!url) {
  console.error(
    "DATABASE_URL missing. Set the Neon URI (production) or a local URI such as postgres://postgres@localhost:5432/receipt",
  );
  process.exit(1);
}

let qImpl;

if (/neon\.tech/i.test(url)) {
  const sql = neon(url);
  qImpl = sql.query.bind(sql);
} else {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 5, connect_timeout: 10 });
  qImpl = (query, params) => sql.unsafe(query, params ?? []);
}

export async function q(query, params) {
  return qImpl(query, params);
}
export default q;
