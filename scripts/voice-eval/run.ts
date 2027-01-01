/**
 * Mengukur ketepatan dan kecepatan catat suara dengan kalimat buatan.
 *
 *   bun scripts/voice-eval/run.ts                         pengurai lokal saja
 *   bun scripts/voice-eval/run.ts gemini-3.1-flash-lite   satu model atau lebih
 *
 * Model memakai GOOGLE_AI_STUDIO_API_KEY dan ikut mengurangi jatah hariannya.
 */

import { setTimeout as sleep } from "node:timers/promises";
import type { VoiceCategorizeResult } from "@/lib/voice";
import {
  categorizeTranscript,
  GEMINI_MODELS,
  parseTranscriptFallback,
} from "@/lib/voice";
import { CASES, CONTEXT } from "./cases";
import { findMistakes } from "./score";

/** Jatah gratis Gemini 15 permintaan per menit untuk setiap model. */
const MODEL_GAP_MS = 4200;

type Read = (
  say: string
) => Parameters<typeof findMistakes>[1] | Promise<VoiceCategorizeResult>;

async function evaluate(label: string, read: Read, gapMs = 0) {
  const answers = CASES.map(async (item, index) => {
    await sleep(index * gapMs);
    const start = performance.now();
    const mistakes = findMistakes(item, await read(item.say));
    if (mistakes.length > 0) {
      console.log(`  x ${label} "${item.say}": ${mistakes.join("; ")}`);
    }
    return { isCorrect: mistakes.length === 0, ms: performance.now() - start };
  });
  const results = (await Promise.allSettled(answers)).flatMap((answer) =>
    answer.status === "fulfilled" ? [answer.value] : []
  );
  const correct = results.filter((result) => result.isCorrect).length;
  const times = results.map((result) => result.ms).sort((a, b) => a - b);
  const at = (share: number) =>
    Math.round(times[Math.floor((times.length - 1) * share)] ?? 0);
  console.log(
    `${label}: ${correct} benar dari ${results.length} yang dijawab (${CASES.length} kalimat), tengah ${at(0.5)} ms, p90 ${at(0.9)} ms`
  );
}

const modelIds = process.argv.slice(2);
if (modelIds.length === 0) {
  await evaluate("pengurai lokal", (say) =>
    parseTranscriptFallback(say, CONTEXT)
  );
}
await Promise.all(
  modelIds.map((id) => {
    const model = GEMINI_MODELS.find((item) => item.id === id) ?? { id };
    return evaluate(
      id,
      async (transcript) => {
        const result = await categorizeTranscript({
          apiKey: process.env.GOOGLE_AI_STUDIO_API_KEY,
          context: CONTEXT,
          models: [model],
          transcript,
        });
        if (result.model === "local-fallback") {
          throw new Error(`${id} tidak menjawab.`);
        }
        return result;
      },
      MODEL_GAP_MS
    );
  })
);
