#!/usr/bin/env bun
// Migration runner: applies SQL migration files in order, tracking applied
// versions in _migrations. Works over the Neon HTTP driver so it runs from
// restricted networks (no raw TCP required).
import { neon } from "@neondatabase/serverless";
import { readdirSync, readFileSync } from "node:fs";
import { join, basename } from "node:path";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const sql = neon(url);
const q = sql.query.bind(sql);

// ensure tracking table
await sql`create table if not exists _migrations (version text primary key, applied_at timestamptz not null default now())`;

const dir = join(import.meta.dir, "..", "db", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const applied = new Set((await sql`select version from _migrations`).map((r) => r.version));

for (const file of files) {
  if (applied.has(basename(file))) {
    console.log(`skip (applied): ${file}`);
    continue;
  }
  const raw = readFileSync(join(dir, file), "utf8");
  // strip comments, split on ; at line ends (schema contains no functions)
  const statements = raw
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  console.log(`applying: ${file} (${statements.length} statements)`);
  try {
    for (const stmt of statements) {
      await q(stmt);
    }
    await sql`insert into _migrations (version) values (${basename(file)})`;
    console.log(`applied: ${file}`);
  } catch (err) {
    console.error(`FAILED on ${file}: ${err.message}`);
    process.exit(1);
  }
}
console.log("migrations complete");
