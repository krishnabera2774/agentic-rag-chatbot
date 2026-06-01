/**
 * Ingestion: read .md/.txt files from data/, chunk them, embed each chunk, and
 * upsert into the `chunks` table.
 *
 * Usage:  npm run ingest            (ingests everything under ./data)
 *         npm run ingest -- --reset (clears the table first)
 *
 * Run db/schema.sql against your database before the first ingest.
 */
import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { pool, toVectorLiteral } from "../lib/db";
import { embed } from "../lib/embeddings";
import { chunkText } from "../lib/chunk";

const DATA_DIR = join(process.cwd(), "data");
const SUPPORTED = new Set([".md", ".txt"]);
const EMBED_BATCH = 64;

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full)));
    } else if (SUPPORTED.has(extname(entry.name).toLowerCase())) {
      files.push(full);
    }
  }
  return files;
}

async function main() {
  const reset = process.argv.includes("--reset");

  if (reset) {
    console.log("Resetting chunks table…");
    await pool.query("TRUNCATE chunks RESTART IDENTITY");
  }

  const files = await listFiles(DATA_DIR).catch(() => []);
  if (files.length === 0) {
    console.error(`No .md/.txt files found in ${DATA_DIR}`);
    process.exit(1);
  }

  let totalChunks = 0;

  for (const file of files) {
    const raw = await readFile(file, "utf8");
    const rel = file.replace(process.cwd() + "/", "").replace(/\\/g, "/");
    const chunks = chunkText(raw);
    console.log(`• ${rel}: ${chunks.length} chunks`);

    // Embed in batches to stay under provider request limits.
    for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
      const batch = chunks.slice(i, i + EMBED_BATCH);
      const vectors = await embed(batch);

      // Multi-row insert.
      const values: string[] = [];
      const params: unknown[] = [];
      batch.forEach((content, j) => {
        const base = j * 3;
        values.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
        params.push(rel, content, toVectorLiteral(vectors[j]));
      });
      await pool.query(
        `INSERT INTO chunks (source, content, embedding) VALUES ${values.join(", ")}`,
        params,
      );
      totalChunks += batch.length;
    }
  }

  console.log(`\nDone. Ingested ${totalChunks} chunks from ${files.length} file(s).`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
