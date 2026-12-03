import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

// Lazy singleton: never throws at import time (build must collect page data
// without runtime secrets; env vars are injected at function runtime).
let _client: NeonQueryFunction<false, false> | null = null;

function client(): NeonQueryFunction<false, false> {
  if (!_client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _client = neon(url);
  }
  return _client;
}

/** Tagged-template usage: sql`select * from t where id = ${id}` */
export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  return client()(strings, ...(values as never[])) as ReturnType<NeonQueryFunction<false, false>>;
}

/** Conventional usage with $1 placeholders: q<Row>("select ... $1", [id]) */
export function q<T = Record<string, unknown>>(query: string, params?: unknown[]): Promise<T[]> {
  return (client() as unknown as { query: (q: string, p?: unknown[]) => Promise<T[]> }).query(query, params);
}
