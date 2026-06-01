# Agentic RAG Chatbot

A full-stack, agentic **Retrieval-Augmented Generation** chatbot: **Next.js 15 +
TypeScript + Claude (official `@anthropic-ai/sdk`) + Postgres/pgvector**, with
token **streaming**, **tool calling**, **prompt caching**, inline **citations**,
and an automated **evaluation suite**.

Built as a portfolio project to demonstrate an end-to-end, production-shaped AI
application — not just a single API call.

## Architecture

```
┌──────────────┐   POST /api/chat    ┌──────────────────────────────┐
│  Chat UI     │ ──────────────────▶ │  Route Handler (Node runtime)│
│  (React 19,  │ ◀── NDJSON stream ─ │  ├─ embed query              │
│   streaming) │                     │  ├─ pgvector top-k retrieval │
└──────────────┘                     │  ├─ Claude streaming         │
                                      │  └─ agentic tool loop        │
                                      └───────┬───────────────┬──────┘
                                              ▼               ▼
                                   ┌────────────────┐  ┌──────────────┐
                                   │ Postgres +     │  │ Claude API   │
                                   │ pgvector       │  │ (Anthropic)  │
                                   └────────────────┘  └──────────────┘
```

- **`app/api/chat/route.ts`** — the core. Retrieves context, streams Claude's
  response token-by-token over NDJSON, and runs a manual agentic loop that
  executes tools and continues until the model is done.
- **`lib/`** — `anthropic` (client + frozen system prompt), `db` (pg pool +
  pgvector helpers), `embeddings`, `retrieval`, `tools`, `chunk`.
- **`components/Chat.tsx`** — streaming chat UI that renders deltas, tool calls,
  citations, and token usage.
- **`scripts/`** — `ingest.ts` (chunk → embed → store) and `eval.ts` (scored
  Q&A harness).

## Prerequisites

- **Node.js 20+** — install from [nodejs.org](https://nodejs.org) or
  `winget install OpenJS.NodeJS.LTS`.
- An **Anthropic API key** — https://console.anthropic.com
- An **OpenAI API key** for embeddings (or swap the provider in
  `lib/embeddings.ts`).
- A **Postgres database with pgvector** — free tier on
  [Supabase](https://supabase.com) or [Neon](https://neon.tech).

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env       # then fill in the values

# 3. Create the schema (pgvector extension + tables). Needs DATABASE_URL set.
npm run db:setup           # or run db/schema.sql via your DB's SQL console

# 4. Ingest the knowledge base (sample content lives in data/)
npm run ingest             # add --reset to clear the table first

# 5. Run it
npm run dev                # http://localhost:3000
```

Replace the files in `data/` with your own material (docs, notes, your resume,
a project's documentation), then re-run `npm run ingest`.

## Evaluation

```bash
npm run eval
```

Runs `eval/dataset.json` through the retrieval-and-answer path and uses an LLM
judge to score each answer, printing per-case PASS/FAIL and an overall accuracy
figure. Add more cases to tighten the estimate. This is what lets you put a
**number** on quality instead of a vibe.

## Streaming protocol

The API streams **newline-delimited JSON (NDJSON)**. Each line is one event:

| `type`    | payload                          | when                       |
| --------- | -------------------------------- | -------------------------- |
| `sources` | `sources[]`                      | once, before the answer    |
| `delta`   | `text`                           | per token chunk            |
| `tool`    | `name`, `input`                  | when the agent calls a tool|
| `done`    | `usage` (tokens, cache hits)     | once, at the end           |
| `error`   | `message`                        | on failure                 |

## Prompt caching — how it works here

Anthropic prompt caching is a **prefix match**: the request renders as
`tools → system → messages`, and a `cache_control` breakpoint caches everything
up to that point.

- The **system prompt** is frozen (no timestamps/IDs interpolated) and marked
  with `cache_control: { type: "ephemeral" }`, so it + the tool definitions form
  a reusable cached prefix.
- The **retrieved passages change every request**, so they are passed in the
  user turn and deliberately **not** cached — caching volatile content would
  only pay the write premium with no reads.

> Note: the cache only engages once the cached prefix exceeds the model's
> minimum (~4096 tokens for Opus, ~1024–2048 for Sonnet). With a short system
> prompt you may see `cache_read_input_tokens: 0` — that's expected. Watch the
> `usage` line in the UI; the savings appear once you add a larger stable
> instruction block or many tools. Verify with `cache_read_input_tokens`.

## Deploying to Render (persistent server — recommended)

This app streams a long-running agentic loop on the Node.js runtime, which suits
a persistent server better than serverless. Render can also host the pgvector
Postgres, so app + DB live in one place.

1. **Database:** New → PostgreSQL (free). After it's created, run `npm run db:setup`
   locally against its **External** connection string to enable pgvector and
   create the tables, then `npm run ingest`.
2. **Web service:** New → Web Service → connect this repo.
   - Build command: `npm install && npm run build`
   - Start command: `npm run start`
   - Env vars: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL` (the
     External URL), `ANTHROPIC_MODEL`.
3. Deploy. Every push to `main` auto-deploys. (Free web services cold-start
   after inactivity.)

## Deploying to Vercel

1. Push to GitHub and import the repo in Vercel.
2. Set env vars (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`,
   `ANTHROPIC_MODEL`). Use your database's **pooled** connection string for
   serverless.
3. Deploy. The chat route runs on the Node.js runtime (required by `pg`).

## Design notes / resume talking points

- **Manual agentic loop with streaming** — streams text *and* handles tool use
  in one loop, rather than leaning on a framework. Shows you understand the
  request/response and tool-result lifecycle.
- **Grounding + citations** — answers are constrained to retrieved context and
  cite sources, with an explicit "say when you don't know" instruction.
- **Measured quality** — the eval suite produces an accuracy metric.
- **Cost/latency awareness** — prompt caching wired correctly, token usage
  surfaced in the UI.

### Alternative: Vercel AI SDK

This project uses the official `@anthropic-ai/sdk` for precise control over
prompt caching and the tool loop. If you prefer the **Vercel AI SDK**
(`ai` + `@ai-sdk/anthropic`), you can swap the route for `streamText` and the UI
for the `useChat` hook — less code, with caching configured via
`providerOptions.anthropic.cacheControl`. Both are valid; this implementation
favors transparency.

## Sample resume bullet

> Built and deployed a full-stack agentic RAG chatbot (Next.js, TypeScript,
> Claude, pgvector/Postgres) with streaming responses, tool-calling, and source
> citations; wired prompt caching for cost/latency reduction and validated
> answer groundedness via a custom LLM-judged evaluation suite.
