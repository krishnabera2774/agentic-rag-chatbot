/**
 * Naive but effective character-based chunker with overlap. Splits on paragraph
 * boundaries first, then packs paragraphs into chunks of ~maxChars with a small
 * overlap so context isn't lost across chunk boundaries.
 *
 * For production you might use a token-aware splitter or semantic chunking, but
 * this is a solid, dependency-free baseline.
 */
export function chunkText(
  text: string,
  maxChars = 1200,
  overlapChars = 150,
): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  for (const para of paragraphs) {
    if (current.length + para.length + 2 <= maxChars) {
      current = current ? `${current}\n\n${para}` : para;
      continue;
    }

    if (current) chunks.push(current);

    if (para.length <= maxChars) {
      // Start a new chunk, carrying a tail of the previous one as overlap.
      const overlap = current.slice(-overlapChars);
      current = overlap ? `${overlap}\n\n${para}` : para;
    } else {
      // A single paragraph longer than maxChars — hard-split it.
      for (let i = 0; i < para.length; i += maxChars - overlapChars) {
        chunks.push(para.slice(i, i + maxChars));
      }
      current = "";
    }
  }

  if (current) chunks.push(current);
  return chunks;
}
