import { query, toVectorLiteral } from "./db";
import { embedOne } from "./embeddings";

export interface RetrievedChunk {
  id: number;
  source: string;
  content: string;
  /** Cosine distance (0 = identical). Lower is more similar. */
  distance: number;
}

/**
 * Retrieve the top-k most relevant chunks for a query using cosine distance
 * over pgvector. The `<=>` operator is cosine distance; the matching ivfflat
 * index in schema.sql uses vector_cosine_ops.
 */
export async function retrieve(
  queryText: string,
  k = Number(process.env.RAG_TOP_K ?? 5),
): Promise<RetrievedChunk[]> {
  const queryEmbedding = await embedOne(queryText);

  const rows = await query<RetrievedChunk>(
    `SELECT id, source, content, embedding <=> $1 AS distance
       FROM chunks
       ORDER BY embedding <=> $1
       LIMIT $2`,
    [toVectorLiteral(queryEmbedding), k],
  );

  return rows;
}

/**
 * Format retrieved chunks into a numbered context block the model can cite as
 * [1], [2], … The numbering here MUST match what we expose to the UI as sources.
 */
export function formatContext(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return "(no relevant context found)";
  return chunks
    .map((c, i) => `[${i + 1}] (source: ${c.source})\n${c.content}`)
    .join("\n\n");
}
