import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import type { Sql } from "postgres";

// Lazy singleton: never throws at import time (build must collect page data
// without runtime secrets; env vars are injected at function runtime).
//
// Driver selection by DATABASE_URL host:
//   - *.neon.tech  -> Neon HTTP serverless driver (production, restricted networks)
//   - anything else -> standard Postgres TCP driver (local dev Postgres)
type Row = Record<string, unknown>;

let _neon: NeonQueryFunction<false, false> | null = null;
let _tcp: Sql | null = null;

function isNeonUrl(url: string): boolean {
  return /neon\.tech/i.test(url);
}

function neonClient(): NeonQueryFunction<false, false> {
  if (!_neon) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _neon = neon(url);
  }
  return _neon;
}

async function tcpClient(): Promise<Sql> {
  if (!_tcp) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const { default: postgres } = await import("postgres");
    _tcp = postgres(url, { max: 5, connect_timeout: 10 });
  }
  return _tcp;
}

/** Tagged-template usage: sql`select * from t where id = ${id}` */
export function sql(strings: TemplateStringsArray, ...values: unknown[]): Promise<Row[]> {
  const url = process.env.DATABASE_URL ?? "";
  if (url && isNeonUrl(url)) {
    return neonClient()(strings, ...(values as never[])) as unknown as Promise<Row[]>;
  }
  if (!url) {
    // Deferred failure: keep the message honest without breaking import.
    throw new Error("DATABASE_URL is not set");
  }
  return tcpClient().then((client) => client(strings, ...(values as never[])) as unknown as Promise<Row[]>);
}

/** Conventional usage with $1 placeholders: q<Row>("select ... $1", [id]) */
export async function q<T = Record<string, unknown>>(query: string, params?: unknown[]): Promise<T[]> {
  const url = process.env.DATABASE_URL ?? "";
  if (url && isNeonUrl(url)) {
    return (neonClient() as unknown as { query: (q: string, p?: unknown[]) => Promise<T[]> }).query(
      query,
      params,
    );
  }
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = await tcpClient();
  return (client.unsafe(query, params ?? []) as unknown as Promise<T[]>);
}
