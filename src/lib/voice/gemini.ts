import { GoogleGenAI } from "@google/genai";
import {
  GEMINI_MIN_ATTEMPT_BUDGET_MS,
  GEMINI_MODEL_CHAIN,
  GEMINI_MODEL_TIMEOUT_MS,
  GEMINI_RECEIPT_MODEL_TIMEOUT_MS,
  GEMINI_TOTAL_TIMEOUT_MS,
  LOCAL_FALLBACK_MODEL,
  MAX_RECEIPT_IMAGE_BYTES,
  MAX_TRANSCRIPT_LENGTH,
} from "./constants";
import { parseTranscriptFallback } from "./fallback";
import { buildSetupFallbackSummary } from "./fallback-setup";
import { buildOutOfContextResult, detectOutOfContextPrompt } from "./guard";
import {
  normalizeVoiceDrafts,
  normalizeVoiceSetupDrafts,
  sanitizeFriendlyCopy,
} from "./normalize";
import {
  buildReceiptScanPrompt,
  buildVoiceCategorizationPrompt,
  GEMINI_RESPONSE_SCHEMA,
  RECEIPT_RESPONSE_SCHEMA,
} from "./prompt";
import { uint8ArrayToBase64 } from "./stt";
import type {
  RawVoiceCategoryDraft,
  RawVoiceDraft,
  RawVoiceSettlementDraft,
  RawVoiceWalletDraft,
  VoiceCategorizationContext,
  VoiceCategorizeResult,
} from "./types";
import { VoicePipelineError } from "./types";

const MARKDOWN_FENCE_START_REGEX = /^```(?:json)?\s*/iu;
const MARKDOWN_FENCE_END_REGEX = /\s*```$/u;

interface RawGeminiPayload {
  categoryDrafts?: RawVoiceCategoryDraft[];
  drafts?: RawVoiceDraft[];
  extractedText?: string;
  isOutOfContext?: boolean;
  settlementDrafts?: RawVoiceSettlementDraft[];
  summary?: string;
  walletDrafts?: RawVoiceWalletDraft[];
}

function parseGeminiJsonPayload(rawText: string): RawGeminiPayload | null {
  const cleaned = rawText
    .trim()
    .replace(MARKDOWN_FENCE_START_REGEX, "")
    .replace(MARKDOWN_FENCE_END_REGEX, "")
    .trim();

  if (!cleaned) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const drafts = Array.isArray(record.drafts)
      ? (record.drafts as RawVoiceDraft[])
      : [];
    const walletDrafts = Array.isArray(record.walletDrafts)
      ? (record.walletDrafts as RawVoiceWalletDraft[])
      : [];
    const categoryDrafts = Array.isArray(record.categoryDrafts)
      ? (record.categoryDrafts as RawVoiceCategoryDraft[])
      : [];
    const settlementDrafts = Array.isArray(record.settlementDrafts)
      ? (record.settlementDrafts as RawVoiceSettlementDraft[])
      : [];
    const summary =
      typeof record.summary === "string" ? record.summary.trim() : undefined;
    const extractedText =
      typeof record.extractedText === "string"
        ? record.extractedText.trim()
        : undefined;
    const isOutOfContext = record.isOutOfContext === true;
    return {
      isOutOfContext,
      drafts,
      walletDrafts,
      categoryDrafts,
      settlementDrafts,
      summary,
      extractedText,
    };
  } catch {
    return null;
  }
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
}

async function runWithAbortTimeout<T>(
  timeoutMs: number,
  task: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`GEMINI_TIMEOUT_${timeoutMs}ms`);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(controller.signal), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function requestGeminiStructuredDrafts(params: {
  ai: GoogleGenAI;
  context: VoiceCategorizationContext;
  model: string;
  prompt: { systemInstruction: string; userPrompt: string };
  startTime: number;
  timeoutMs: number;
  transcript: string;
}): Promise<VoiceCategorizeResult | null> {
  const { ai, context, model, prompt, startTime, timeoutMs, transcript } =
    params;

  try {
    const response = await runWithAbortTimeout(timeoutMs, (abortSignal) =>
      ai.models.generateContent({
        model,
        contents: prompt.userPrompt,
        config: {
          systemInstruction: prompt.systemInstruction,
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
          abortSignal,
        },
      })
    );

    const payload = parseGeminiJsonPayload(response.text ?? "");
    if (!payload) {
      return null;
    }

    if (payload.isOutOfContext) {
      return buildOutOfContextResult({
        transcript,
        model,
        latencyMs: performance.now() - startTime,
      });
    }

    const { drafts, walletDrafts, categoryDrafts, settlementDrafts } =
      normalizeVoiceSetupDrafts({
        context,
        rawDrafts: payload.drafts ?? [],
        rawWalletDrafts: payload.walletDrafts ?? [],
        rawCategoryDrafts: payload.categoryDrafts ?? [],
        rawSettlementDrafts: payload.settlementDrafts ?? [],
      });
    const defaultSummary = buildSetupFallbackSummary({
      walletCount: walletDrafts.length,
      categoryCount: categoryDrafts.length,
      settlementCount: settlementDrafts.length,
      txCount: drafts.length,
    });
    const summary = payload.summary
      ? sanitizeFriendlyCopy(payload.summary)
      : defaultSummary;

    return {
      transcript,
      summary,
      model,
      latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
      drafts,
      walletDrafts,
      categoryDrafts,
      settlementDrafts,
    };
  } catch {
    return null;
  }
}

/**
 * Categorizes an Indonesian transcript into structured Draft Transaksi AI items
 * (plus optional new wallet and category setup drafts). Runs the zero-token
 * local guardrail before calling the verified `GEMINI_MODEL_CHAIN` on `v1beta`
 * with per-model and total wall-clock timeouts, falling back to the
 * deterministic local parser only when the API key is missing or every model
 * fails/times out.
 */
export async function categorizeTranscript(params: {
  apiKey?: string | null;
  context: VoiceCategorizationContext;
  transcript: string;
}): Promise<VoiceCategorizeResult> {
  const transcript = params.transcript.trim();
  if (!transcript) {
    throw new VoicePipelineError(
      "Transkrip catatan suara tidak boleh kosong.",
      {
        status: 400,
        code: "EMPTY_TRANSCRIPT_INPUT",
      }
    );
  }
  if (transcript.length > MAX_TRANSCRIPT_LENGTH) {
    throw new VoicePipelineError(
      `Transkrip terlalu panjang (maksimal ${MAX_TRANSCRIPT_LENGTH} karakter).`,
      { status: 400, code: "TRANSCRIPT_TOO_LONG" }
    );
  }

  const startTime = performance.now();

  if (detectOutOfContextPrompt(transcript)) {
    return buildOutOfContextResult({
      transcript,
      latencyMs: performance.now() - startTime,
    });
  }

  const apiKey = params.apiKey?.trim() ?? "";

  if (apiKey) {
    const ai = createGeminiClient(apiKey);
    const prompt = buildVoiceCategorizationPrompt(transcript, params.context);

    for (const model of GEMINI_MODEL_CHAIN) {
      const remainingBudgetMs =
        GEMINI_TOTAL_TIMEOUT_MS - (performance.now() - startTime);
      if (remainingBudgetMs < GEMINI_MIN_ATTEMPT_BUDGET_MS) {
        break;
      }

      // biome-ignore lint/performance/noAwaitInLoops: sequential capability-first fallback avoids burning lower-tier quotas when higher-tier models succeed
      const attemptResult = await requestGeminiStructuredDrafts({
        ai,
        model,
        prompt,
        context: params.context,
        transcript,
        startTime,
        timeoutMs: Math.min(GEMINI_MODEL_TIMEOUT_MS, remainingBudgetMs),
      });
      if (attemptResult) {
        return attemptResult;
      }
    }
  }

  const fallback = parseTranscriptFallback(transcript, params.context);
  return {
    transcript,
    summary: fallback.summary,
    model: LOCAL_FALLBACK_MODEL,
    latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
    drafts: fallback.drafts,
    walletDrafts: fallback.walletDrafts,
    categoryDrafts: fallback.categoryDrafts,
    settlementDrafts: fallback.settlementDrafts,
    ...(fallback.isOutOfContext ? { isOutOfContext: true } : {}),
  };
}

async function requestGeminiReceiptDrafts(params: {
  ai: GoogleGenAI;
  base64Image: string;
  context: VoiceCategorizationContext;
  mimeType: string;
  model: string;
  prompt: { systemInstruction: string; userPrompt: string };
  startTime: number;
  timeoutMs: number;
}): Promise<VoiceCategorizeResult | null> {
  const {
    ai,
    base64Image,
    context,
    mimeType,
    model,
    prompt,
    startTime,
    timeoutMs,
  } = params;

  try {
    const response = await runWithAbortTimeout(timeoutMs, (abortSignal) =>
      ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  data: base64Image,
                  mimeType,
                },
              },
              {
                text: prompt.userPrompt,
              },
            ],
          },
        ],
        config: {
          systemInstruction: prompt.systemInstruction,
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: RECEIPT_RESPONSE_SCHEMA,
          abortSignal,
        },
      })
    );

    const payload = parseGeminiJsonPayload(response.text ?? "");
    if (!payload) {
      return null;
    }

    const drafts = normalizeVoiceDrafts(payload.drafts ?? [], context, {
      isReceipt: true,
    });
    const defaultSummary =
      drafts.length > 0
        ? `Berhasil membaca ${drafts.length} transaksi dari foto. Periksa detailnya sebelum disimpan, ya.`
        : "Foto belum terbaca sebagai struk atau nominal totalnya kurang jelas. Coba foto ulang di tempat terang atau catat manual.";
    const summary = payload.summary
      ? sanitizeFriendlyCopy(payload.summary)
      : defaultSummary;
    const transcript = sanitizeFriendlyCopy(payload.extractedText ?? "");

    return {
      transcript,
      summary,
      model,
      latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
      drafts,
      walletDrafts: [],
      categoryDrafts: [],
      settlementDrafts: [],
    };
  } catch {
    return null;
  }
}

/**
 * Scans an ephemeral receipt photo, QRIS slip, transfer proof, or handwritten
 * warung note in memory via the verified `GEMINI_MODEL_CHAIN` on `v1beta` with
 * per-model and total wall-clock timeouts. Never persists image bytes.
 */
export async function scanReceiptImageWithGemini(params: {
  apiKey?: string | null;
  bytes: Uint8Array;
  context: VoiceCategorizationContext;
  mimeType: string;
}): Promise<VoiceCategorizeResult> {
  const { bytes, context, mimeType } = params;
  const apiKey = params.apiKey?.trim() ?? "";

  if (bytes.length === 0) {
    throw new VoicePipelineError(
      "Berkas foto struk kosong. Silakan ambil atau pilih ulang foto.",
      { status: 400, code: "EMPTY_RECEIPT_IMAGE" }
    );
  }

  if (bytes.length > MAX_RECEIPT_IMAGE_BYTES) {
    throw new VoicePipelineError(
      "Ukuran foto struk melebihi batas maksimal 5 MB.",
      { status: 413, code: "RECEIPT_IMAGE_TOO_LARGE" }
    );
  }

  if (!apiKey) {
    throw new VoicePipelineError(
      "Pemindaian foto struk otomatis belum tersedia saat ini. Kamu bisa mencatat transaksi secara manual.",
      { status: 503, code: "RECEIPT_SCAN_UNAVAILABLE" }
    );
  }

  const startTime = performance.now();
  const base64Image = uint8ArrayToBase64(bytes);
  const ai = createGeminiClient(apiKey);
  const prompt = buildReceiptScanPrompt(context);

  for (const model of GEMINI_MODEL_CHAIN) {
    const remainingBudgetMs =
      GEMINI_TOTAL_TIMEOUT_MS - (performance.now() - startTime);
    if (remainingBudgetMs < GEMINI_MIN_ATTEMPT_BUDGET_MS) {
      break;
    }

    // biome-ignore lint/performance/noAwaitInLoops: sequential capability-first fallback avoids burning lower-tier quotas when higher-tier models succeed
    const attemptResult = await requestGeminiReceiptDrafts({
      ai,
      base64Image,
      mimeType,
      model,
      prompt,
      context,
      startTime,
      timeoutMs: Math.min(GEMINI_RECEIPT_MODEL_TIMEOUT_MS, remainingBudgetMs),
    });
    if (attemptResult) {
      return attemptResult;
    }
  }

  throw new VoicePipelineError(
    "Pemindaian foto struk sedang tidak bisa diakses. Coba ulangi beberapa saat lagi atau catat secara manual.",
    { status: 503, code: "RECEIPT_SCAN_UNAVAILABLE" }
  );
}
