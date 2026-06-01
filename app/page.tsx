import Chat from "@/components/Chat";

export default function Home() {
  return (
    <main className="page">
      <header className="header">
        <h1>Agentic RAG Chatbot</h1>
        <p>
          Next.js 15 · Claude · pgvector — streaming answers with citations and
          tool use.
        </p>
      </header>
      <Chat />
    </main>
  );
}
