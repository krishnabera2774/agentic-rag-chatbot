/**
 * Evaluation harness. For each question in eval/dataset.json it:
 *   1. retrieves context (the same path the app uses),
 *   2. asks Claude to answer grounded in that context,
 *   3. uses an LLM judge to score the answer against the expected answer.
 *
 * Prints per-item PASS/FAIL and an overall accuracy number you can quote on
 * your resume (e.g. "validated answer groundedness at N% via a custom eval
 * suite"). Extend eval/dataset.json with more cases for a tighter estimate.
 *
 * Usage:  npm run eval
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { pool } from "../lib/db";
import { retrieve, formatContext } from "../lib/retrieval";
import { SYSTEM_PROMPT } from "../lib/anthropic";

const anthropic = new Anthropic();
const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-4-8";

interface EvalCase {
  question: string;
  expected: string;
}

function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

async function answer(question: string): Promise<string> {
  const chunks = await retrieve(question);
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Context passages:\n\n${formatContext(chunks)}\n\n---\nQuestion: ${question}`,
      },
    ],
  });
  return textOf(res);
}

async function judge(
  question: string,
  expected: string,
  actual: string,
): Promise<{ pass: boolean; reason: string }> {
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 512,
    system:
      "You are a strict grader. Decide whether the ACTUAL answer is consistent " +
      "with the EXPECTED answer for the QUESTION. The actual answer need not be " +
      "worded identically, but it must not contradict the expected answer and " +
      "must capture its key point. If the expected answer says the info is not " +
      "available, the actual answer should decline rather than fabricate. " +
      'Respond with a JSON object: {"pass": boolean, "reason": string}.',
    messages: [
      {
        role: "user",
        content: `QUESTION: ${question}\n\nEXPECTED: ${expected}\n\nACTUAL: ${actual}`,
      },
    ],
    output_config: {
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            pass: { type: "boolean" },
            reason: { type: "string" },
          },
          required: ["pass", "reason"],
          additionalProperties: false,
        },
      },
    },
  });
  return JSON.parse(textOf(res));
}

async function main() {
  const dataset = JSON.parse(
    await readFile(join(process.cwd(), "eval", "dataset.json"), "utf8"),
  ) as EvalCase[];

  let passed = 0;
  console.log(`Running ${dataset.length} eval cases against ${MODEL}…\n`);

  for (const [i, item] of dataset.entries()) {
    const actual = await answer(item.question);
    const verdict = await judge(item.question, item.expected, actual);
    if (verdict.pass) passed++;

    console.log(`${verdict.pass ? "✅ PASS" : "❌ FAIL"}  ${i + 1}. ${item.question}`);
    console.log(`   → ${actual.replace(/\n/g, " ").slice(0, 160)}`);
    if (!verdict.pass) console.log(`   reason: ${verdict.reason}`);
    console.log();
  }

  const accuracy = ((passed / dataset.length) * 100).toFixed(1);
  console.log(`Accuracy: ${passed}/${dataset.length} = ${accuracy}%`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
