import { neon } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const client = neon(process.env.DATABASE_URL);

/** Tagged-template usage: sql`select * from t where id = ${id}` */
export const sql = client;

/** Conventional usage with $1 placeholders: q<Row>("select ... $1", [id]) */
export const q = client.query.bind(client) as <T = Record<string, unknown>>(
  query: string,
  params?: unknown[],
) => Promise<T[]>;
