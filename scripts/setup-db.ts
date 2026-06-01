/**
 * One-time database setup: applies db/schema.sql (pgvector extension + chunks
 * table + index) using DATABASE_URL. Run this instead of needing a psql client.
 *
 * Usage:  npm run db:setup
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pool } from "../lib/db";

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set — see .env.example.");
    process.exit(1);
  }

  const sql = await readFile(join(process.cwd(), "db", "schema.sql"), "utf8");
  // The simple query protocol runs multiple statements in one call.
  await pool.query(sql);
  console.log("Schema applied: pgvector extension, chunks table, and index are ready.");
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
