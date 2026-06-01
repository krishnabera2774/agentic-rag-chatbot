# Agentic RAG Chatbot — Project Overview

This document is sample knowledge-base content. Replace the files in `data/`
with your own material (docs, notes, your resume, an open-source project's
documentation) and re-run `npm run ingest`.

## What this project is

This is an agentic Retrieval-Augmented Generation (RAG) chatbot built as a
portfolio and learning project. It demonstrates an end-to-end, production-shaped
AI application: a Next.js front end, a streaming API route, vector search over a
knowledge base, tool-calling, prompt caching, source citations, and an
automated evaluation suite.

## Architecture

- **Front end / back end:** Next.js 15 (App Router) with React 19. The chat UI
  is a client component that streams tokens from a server Route Handler.
- **Language model:** Anthropic's Claude models, called through the official
  `@anthropic-ai/sdk`. The server uses a manual agentic loop so it can stream
  text, execute tools, and continue until the model is done.
- **Vector database:** Postgres with the pgvector extension. Document chunks are
  embedded and stored as vectors; queries are answered by cosine-distance
  nearest-neighbor search.
- **Embeddings:** OpenAI `text-embedding-3-small` by default (pluggable).
- **Deployment:** Designed to deploy on Vercel with a managed Postgres such as
  Supabase or Neon.

## How retrieval works

When a user asks a question, the app embeds the question, runs a vector search
against the `chunks` table to find the most relevant passages, and passes those
passages to Claude as numbered context. The assistant answers using only that
context and cites passages inline as [1], [2], and so on.

## How it keeps hallucinations down

The system prompt instructs the model to answer only from the provided context
and tool results, to cite its sources, and to explicitly say when the answer is
not present in the context rather than guessing. Retrieval grounds the answer in
real source material, and citations make every claim traceable.

## Tool calling

Beyond the initial retrieval, the assistant can call a `search_knowledge_base`
tool to fetch additional passages mid-conversation when the first set of context
is insufficient, and a `get_current_time` tool for time-aware questions. The
server runs these tools and feeds the results back to the model in a loop.

## Prompt caching

The system prompt and tool definitions form a stable prefix that Anthropic's
prompt caching can reuse across requests, reducing cost and latency once the
prefix is large enough to meet the model's minimum cacheable size. Per-request
content such as the retrieved passages is intentionally left uncached because it
changes every time.

## Evaluation

A small evaluation suite (`npm run eval`) runs a set of question/answer cases
through the same retrieval-and-answer path and uses an LLM judge to score each
answer against an expected answer, reporting an overall accuracy figure. This
makes quality measurable instead of anecdotal.
