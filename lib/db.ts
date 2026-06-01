import { Pool } from "pg";

/**
 * Postgres connection pool (singleton). In dev, Next.js hot-reload re-imports
 * modules, so we stash the pool on globalThis to avoid exhausting connections.
 */
const globalForPg = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForPg.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    // Most managed Postgres (Supabase/Neon) require SSL.
    ssl: process.env.DATABASE_URL?.includes("sslmode=disable")
      ? false
      : { rejectUnauthorized: false },
    max: 5,
  });

if (process.env.NODE_ENV !== "production") globalForPg.pgPool = pool;

/** Thin typed query helper. */
export async function query<T = unknown>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query(text, params);
  return res.rows as T[];
}

/**
 * pgvector expects a vector literal like "[0.1,0.2,0.3]". node-postgres would
 * otherwise serialize a JS array as a Postgres array ("{...}"), which the
 * vector type rejects — so format it ourselves.
 */
export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.join(",")}]`;
}
