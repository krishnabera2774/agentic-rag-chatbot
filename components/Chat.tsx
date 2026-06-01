"use client";

import { useRef, useState } from "react";

interface Source {
  n: number;
  source: string;
  distance: number;
  preview: string;
}

interface ToolCall {
  name: string;
  input: unknown;
}

interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  tools?: ToolCall[];
  usage?: Usage;
}

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    });
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: Message = { role: "user", content: text };
    // Build the history we send to the API (role + content only).
    const history = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { role: "assistant", content: "" },
    ]);
    setInput("");
    setLoading(true);
    scrollToBottom();

    // Mutate only the last (assistant) message as events stream in.
    const patchLast = (patch: Partial<Message>) =>
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        next[next.length - 1] = { ...last, ...patch };
        return next;
      });
    const appendText = (delta: string) =>
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        next[next.length - 1] = { ...last, content: last.content + delta };
        return next;
      });

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.body) throw new Error("No response body");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const collectedTools: ToolCall[] = [];

      // Parse NDJSON: split on newlines, keep the trailing partial line.
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          switch (event.type) {
            case "sources":
              patchLast({ sources: event.sources });
              break;
            case "delta":
              appendText(event.text);
              break;
            case "tool":
              collectedTools.push({ name: event.name, input: event.input });
              patchLast({ tools: [...collectedTools] });
              break;
            case "done":
              patchLast({ usage: event.usage });
              break;
            case "error":
              appendText(`\n\n⚠️ Error: ${event.message}`);
              break;
          }
          scrollToBottom();
        }
      }
    } catch (err) {
      appendText(`\n\n⚠️ Request failed: ${String(err)}`);
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  }

  return (
    <div className="chat">
      <div className="messages" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="empty">
            Ask a question about the ingested knowledge base.
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="role">{m.role === "user" ? "You" : "Assistant"}</div>

            {m.tools && m.tools.length > 0 && (
              <div className="tools">
                {m.tools.map((t, j) => (
                  <span key={j} className="tool-chip">
                    🔧 {t.name}
                  </span>
                ))}
              </div>
            )}

            <div className="content">
              {m.content || (m.role === "assistant" && loading ? "…" : "")}
            </div>

            {m.sources && m.sources.length > 0 && (
              <details className="sources">
                <summary>{m.sources.length} sources</summary>
                {m.sources.map((s) => (
                  <div key={s.n} className="source">
                    <span className="source-n">[{s.n}]</span>{" "}
                    <span className="source-name">{s.source}</span>
                    <span className="source-dist"> · dist {s.distance}</span>
                    <div className="source-preview">{s.preview}…</div>
                  </div>
                ))}
              </details>
            )}

            {m.usage && (
              <div className="usage">
                {m.usage.input_tokens} in · {m.usage.output_tokens} out
                {m.usage.cache_read_input_tokens > 0 &&
                  ` · ${m.usage.cache_read_input_tokens} cached`}
              </div>
            )}
          </div>
        ))}
      </div>

      <form className="composer" onSubmit={send}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask something…"
          disabled={loading}
        />
        <button type="submit" disabled={loading || !input.trim()}>
          {loading ? "…" : "Send"}
        </button>
      </form>
    </div>
  );
}
