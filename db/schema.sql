-- Run this once against your database (Supabase SQL editor, `psql`, etc.).
-- Requires the pgvector extension.

CREATE EXTENSION IF NOT EXISTS vector;

-- The embedding dimension (1536) must match your embeddings model.
-- text-embedding-3-small -> 1536. If you switch models, change this number
-- (e.g. Voyage voyage-3 -> 1024) and re-run ingestion.
CREATE TABLE IF NOT EXISTS chunks (
  id         BIGSERIAL PRIMARY KEY,
  source     TEXT NOT NULL,
  content    TEXT NOT NULL,
  embedding  VECTOR(1536) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Approximate-nearest-neighbor index for cosine distance (<=>).
-- ivfflat needs data present to build well; if you ingest first then create
-- the index, run: SET maintenance_work_mem = '256MB';  before CREATE INDEX.
-- `lists` ~ sqrt(rows) is a reasonable starting point.
CREATE INDEX IF NOT EXISTS chunks_embedding_idx
  ON chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);
