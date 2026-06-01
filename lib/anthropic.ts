import Anthropic from "@anthropic-ai/sdk";

/**
 * Lazily-created Anthropic client. The SDK constructor throws if
 * ANTHROPIC_API_KEY is missing, and Next.js evaluates route modules during
 * `next build` — so we defer construction until the first request. This keeps
 * the build green and turns a missing key into a clean runtime error.
 */
let _client: Anthropic | null = null;
export function getAnthropic(): Anthropic {
  if (!_client) _client = new Anthropic();
  return _client;
}

/** The Claude model to use, overridable via env. */
export const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8";

/**
 * System prompt for the assistant. Kept frozen (no per-request interpolation
 * like timestamps or user IDs) so it forms a stable prefix that prompt caching
 * can reuse across every request. See README "Prompt caching" for why this
 * matters and when the cache actually engages.
 */
export const SYSTEM_PROMPT = `You are a helpful, precise assistant that answers questions using a knowledge base.

Guidelines:
- Answer ONLY from the provided context and tool results. If the context does not
  contain the answer, say so plainly — do not invent facts.
- Cite your sources inline using bracketed numbers like [1], [2] that refer to the
  numbered context passages you were given.
- Be concise. Prefer a direct answer first, then brief supporting detail.
- If a question needs information you don't have, use the search_knowledge_base tool
  to look for more relevant passages before answering.`;
