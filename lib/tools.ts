import type Anthropic from "@anthropic-ai/sdk";
import { retrieve, formatContext } from "./retrieval";

/**
 * Tool definitions advertised to Claude. These are stable across requests, so
 * they sit in front of the system prompt in the cached prefix — don't build
 * them per-request from user input or the cache breaks.
 */
export const tools: Anthropic.Tool[] = [
  {
    name: "search_knowledge_base",
    description:
      "Search the knowledge base for passages relevant to a query. Use this when " +
      "the passages already provided don't contain enough information to answer, " +
      "or when the user asks a follow-up that needs different context. Returns " +
      "numbered passages with their sources.",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "A focused search query describing what to look for.",
        },
        k: {
          type: "integer",
          description: "How many passages to return (1-10). Defaults to 5.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "get_current_time",
    description:
      "Get the current date and time in ISO 8601 (UTC). Use when the user asks " +
      "about the current time/date or needs to reason about 'now'.",
    input_schema: {
      type: "object",
      properties: {},
    },
  },
];

/**
 * Execute a tool call by name and return a string result for the tool_result
 * block. Errors are returned as strings (the caller marks is_error) so the
 * agent can recover rather than crashing the request.
 */
export async function executeTool(
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case "search_knowledge_base": {
      const q = String(input.query ?? "").trim();
      if (!q) return "Error: 'query' is required.";
      const k = Math.min(Math.max(Number(input.k ?? 5) || 5, 1), 10);
      const chunks = await retrieve(q, k);
      return formatContext(chunks);
    }
    case "get_current_time": {
      return new Date().toISOString();
    }
    default:
      return `Error: unknown tool "${name}".`;
  }
}
