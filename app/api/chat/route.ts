import type Anthropic from "@anthropic-ai/sdk";
import { getAnthropic, MODEL, SYSTEM_PROMPT } from "@/lib/anthropic";
import { retrieve, formatContext } from "@/lib/retrieval";
import { tools, executeTool } from "@/lib/tools";

// pg needs the Node.js runtime (not Edge). maxDuration gives headroom for the
// agentic loop on platforms that enforce a function timeout (e.g. Vercel).
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_STEPS = 5; // safety cap on the agentic tool-use loop

interface UiMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Streaming protocol: newline-delimited JSON (NDJSON). Each line is one event:
 *   {"type":"sources", sources:[...]}        once, up front
 *   {"type":"delta",   text:"..."}           many, as tokens stream
 *   {"type":"tool",    name, input}          when the agent calls a tool
 *   {"type":"done",    usage:{...}}          once, at the end
 *   {"type":"error",   message}              on failure
 * The client parses line-by-line — see components/Chat.tsx.
 */
export async function POST(req: Request) {
  const { messages } = (await req.json()) as { messages: UiMessage[] };

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser) {
    return new Response(JSON.stringify({ error: "No user message." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      // Accumulate usage across every turn of the agentic loop.
      const usage = {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
      };

      try {
        const anthropic = getAnthropic();

        // 1. Retrieve context for the latest question and surface it to the UI.
        const chunks = await retrieve(lastUser.content);
        send({
          type: "sources",
          sources: chunks.map((c, i) => ({
            n: i + 1,
            source: c.source,
            distance: Number(c.distance.toFixed(4)),
            preview: c.content.slice(0, 240),
          })),
        });

        // 2. Build the conversation. Prior turns are passed as-is; the latest
        //    user turn is augmented with the retrieved context block. The
        //    context is per-request (volatile), so it is NOT marked for caching.
        const priorTurns: Anthropic.MessageParam[] = messages
          .slice(0, -1)
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({ role: m.role, content: m.content }));

        const convo: Anthropic.MessageParam[] = [
          ...priorTurns,
          {
            role: "user",
            content:
              `Context passages:\n\n${formatContext(chunks)}\n\n` +
              `---\nQuestion: ${lastUser.content}`,
          },
        ];

        // System prompt as a cacheable block. cache_control marks the stable
        // prefix (tools render before system, so both are cached together).
        // The cache only engages once the prefix exceeds the model's minimum
        // (~4096 tokens for Opus) — see README.
        const system: Anthropic.TextBlockParam[] = [
          {
            type: "text",
            text: SYSTEM_PROMPT,
            cache_control: { type: "ephemeral" },
          },
        ];

        // 3. Agentic loop: stream a turn, run any tool calls, repeat until the
        //    model stops asking for tools (or we hit MAX_STEPS).
        for (let step = 0; step < MAX_STEPS; step++) {
          const turn = anthropic.messages.stream({
            model: MODEL,
            max_tokens: 4096,
            system,
            tools,
            messages: convo,
          });

          turn.on("text", (delta) => send({ type: "delta", text: delta }));

          const message = await turn.finalMessage();

          usage.input_tokens += message.usage.input_tokens ?? 0;
          usage.output_tokens += message.usage.output_tokens ?? 0;
          usage.cache_creation_input_tokens +=
            message.usage.cache_creation_input_tokens ?? 0;
          usage.cache_read_input_tokens +=
            message.usage.cache_read_input_tokens ?? 0;

          // Preserve the full assistant content (including tool_use blocks).
          convo.push({ role: "assistant", content: message.content });

          if (message.stop_reason !== "tool_use") break;

          // Execute every requested tool and feed results back as one user turn.
          const toolResults: Anthropic.ToolResultBlockParam[] = [];
          for (const block of message.content) {
            if (block.type !== "tool_use") continue;
            send({ type: "tool", name: block.name, input: block.input });
            try {
              const result = await executeTool(
                block.name,
                block.input as Record<string, unknown>,
              );
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: result,
              });
            } catch (err) {
              toolResults.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: `Error executing ${block.name}: ${String(err)}`,
                is_error: true,
              });
            }
          }
          convo.push({ role: "user", content: toolResults });
        }

        send({ type: "done", usage });
      } catch (err) {
        console.error("[/api/chat] error:", err);
        send({ type: "error", message: String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
