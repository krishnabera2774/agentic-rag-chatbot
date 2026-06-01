/**
 * Embeddings provider. Defaults to OpenAI's text-embedding-3-small (1536 dims)
 * via raw fetch — no extra SDK dependency.
 *
 * To swap providers (e.g. Voyage AI's voyage-3, 1024 dims):
 *   1. Replace the fetch call below with the new provider's endpoint.
 *   2. Update the vector(N) dimension in db/schema.sql to match the new
 *      embedding size, and re-run ingestion.
 *
 * IMPORTANT: query and document embeddings must come from the SAME model.
 */

const OPENAI_EMBEDDINGS_URL = "https://api.openai.com/v1/embeddings";
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL ?? "text-embedding-3-small";

/** Embed a batch of texts. Returns one vector per input, in order. */
export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "OPENAI_API_KEY is not set. It is required for embeddings — see .env.example.",
    );
  }

  const res = await fetch(OPENAI_EMBEDDINGS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts }),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Embeddings request failed (${res.status}): ${detail}`);
  }

  const json = (await res.json()) as {
    data: { embedding: number[]; index: number }[];
  };

  // The API returns items in input order, but sort by index to be safe.
  return json.data
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);
}

/** Convenience: embed a single string. */
export async function embedOne(text: string): Promise<number[]> {
  const [vec] = await embed([text]);
  return vec;
}
