import type { ContentListUnion } from "@google/genai";
import { GoogleGenAI } from "@google/genai";
import type { GeminiModel } from "./constants";
import {
  GEMINI_MODELS,
  GEMINI_TOTAL_TIMEOUT_MS,
  LOCAL_FALLBACK_MODEL,
  MAX_RECEIPT_IMAGE_BYTES,
  MAX_TRANSCRIPT_LENGTH,
  RECEIPT_HEDGE_MS,
  VOICE_HEDGE_MS,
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
  RECEIPT_REPLY_SCHEMA,
  VOICE_REPLY_SCHEMA,
} from "./prompt";
import type { ModelReply } from "./reply";
import { parseModelReply } from "./reply";
import { uint8ArrayToBase64 } from "./stt";
import type {
  VoiceCategorizationContext,
  VoiceCategorizeResult,
} from "./types";
import { VoicePipelineError } from "./types";

interface ModelQuestion {
  apiKey: string;
  contents: ContentListUnion;
  context: VoiceCategorizationContext;
  /** Jeda sebelum model berikutnya ikut dicoba. */
  hedgeMs: number;
  models?: readonly GeminiModel[];
  schema: unknown;
  systemInstruction: string;
}

interface ModelAnswer {
  model: string;
  reply: ModelReply;
}

/** Hanya nama model dan kode galat yang dicatat, isi ucapan tidak pernah. */
function logModelFailure(model: string, error: unknown) {
  const status =
    error && typeof error === "object" && "status" in error
      ? error.status
      : undefined;
  const reason = error instanceof Error ? error.name : "unknown";
  console.warn(
    JSON.stringify({ event: "gemini_failed", model, reason, status })
  );
}

/**
 * Bertanya ke model pertama. Model berikutnya menyusul begitu yang sebelumnya
 * gagal atau terlalu lama, lalu jawaban sah yang paling dulu datang yang
 * dipakai. Hasilnya null bila semuanya gagal.
 */
async function askGemini(question: ModelQuestion): Promise<ModelAnswer | null> {
  const { context, hedgeMs, models = GEMINI_MODELS } = question;
  // Model pratinjau hanya ada di v1beta.
  const ai = new GoogleGenAI({
    apiKey: question.apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
  const finished = new AbortController();
  const signal = AbortSignal.any([
    finished.signal,
    AbortSignal.timeout(GEMINI_TOTAL_TIMEOUT_MS),
  ]);

  const askModel = async ({ id, thinkingLevel }: GeminiModel) => {
    try {
      const response = await ai.models.generateContent({
        model: id,
        contents: question.contents,
        config: {
          abortSignal: signal,
          responseJsonSchema: question.schema,
          responseMimeType: "application/json",
          systemInstruction: question.systemInstruction,
          temperature: 0,
          thinkingConfig: thinkingLevel && { thinkingLevel },
        },
      });
      const reply = parseModelReply(response.text ?? "", context);
      if (!reply) {
        throw new SyntaxError("Jawaban model bukan JSON yang sah.");
      }
      return { model: id, reply };
    } catch (error) {
      if (!finished.signal.aborted) {
        logModelFailure(id, error);
      }
      throw error;
    }
  };

  const askFrom = async (index: number): Promise<ModelAnswer> => {
    const model = models[index];
    if (!model) {
      throw new Error("Tidak ada model lagi.");
    }
    const answer = askModel(model);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const isLate = await Promise.race([
      answer.then(
        () => false,
        () => true
      ),
      new Promise<true>((resolve) => {
        timer = setTimeout(() => resolve(true), hedgeMs);
      }),
    ]);
    clearTimeout(timer);
    return isLate && !signal.aborted
      ? Promise.any([answer, askFrom(index + 1)])
      : answer;
  };

  try {
    return await askFrom(0);
  } catch {
    return null;
  } finally {
    finished.abort();
  }
}

/**
 * Mengubah ucapan menjadi draf transaksi, dompet, kategori, dan pelunasan.
 * Ucapan di luar topik ditolak tanpa memanggil model. Bila semua model gagal,
 * pengurai lokal yang menggantikan.
 */
export async function categorizeTranscript(params: {
  apiKey?: string | null;
  context: VoiceCategorizationContext;
  models?: readonly GeminiModel[];
  transcript: string;
}): Promise<VoiceCategorizeResult> {
  const { context, models } = params;
  const transcript = params.transcript.trim();
  if (!transcript) {
    throw new VoicePipelineError(
      "Transkrip catatan suara tidak boleh kosong.",
      { status: 400, code: "EMPTY_TRANSCRIPT_INPUT" }
    );
  }
  if (transcript.length > MAX_TRANSCRIPT_LENGTH) {
    throw new VoicePipelineError(
      `Transkrip terlalu panjang (maksimal ${MAX_TRANSCRIPT_LENGTH} karakter).`,
      { status: 400, code: "TRANSCRIPT_TOO_LONG" }
    );
  }

  const startTime = performance.now();
  const getLatency = () => Math.round(performance.now() - startTime);
  if (detectOutOfContextPrompt(transcript)) {
    return buildOutOfContextResult({ latencyMs: getLatency(), transcript });
  }

  const apiKey = params.apiKey?.trim();
  const prompt = buildVoiceCategorizationPrompt(transcript, context);
  const answer = apiKey
    ? await askGemini({
        apiKey,
        contents: prompt.userPrompt,
        context,
        hedgeMs: VOICE_HEDGE_MS,
        models,
        schema: VOICE_REPLY_SCHEMA,
        systemInstruction: prompt.systemInstruction,
      })
    : null;

  if (!answer) {
    return {
      ...parseTranscriptFallback(transcript, context),
      latencyMs: getLatency(),
      model: LOCAL_FALLBACK_MODEL,
      transcript,
    };
  }

  const { model, reply } = answer;
  if (reply.isOutOfContext) {
    return buildOutOfContextResult({
      latencyMs: getLatency(),
      model,
      transcript,
    });
  }
  const result = normalizeVoiceSetupDrafts({
    context,
    rawCategoryDrafts: reply.categoryDrafts,
    rawDrafts: reply.drafts,
    rawSettlementDrafts: reply.settlementDrafts,
    rawWalletDrafts: reply.walletDrafts,
  });
  return {
    ...result,
    latencyMs: getLatency(),
    model,
    summary: buildSetupFallbackSummary({
      categoryCount: result.categoryDrafts.length,
      settlementCount: result.settlementDrafts.length,
      txCount: result.drafts.length,
      walletCount: result.walletDrafts.length,
    }),
    transcript,
  };
}

/** Membaca foto struk atau bukti bayar. Fotonya tidak pernah disimpan. */
export async function scanReceiptImageWithGemini(params: {
  apiKey?: string | null;
  bytes: Uint8Array;
  context: VoiceCategorizationContext;
  mimeType: string;
  models?: readonly GeminiModel[];
}): Promise<VoiceCategorizeResult> {
  const { bytes, context, mimeType, models } = params;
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
  const apiKey = params.apiKey?.trim();
  if (!apiKey) {
    throw new VoicePipelineError(
      "Pemindaian foto struk otomatis belum tersedia saat ini. Kamu bisa mencatat transaksi secara manual.",
      { status: 503, code: "RECEIPT_SCAN_UNAVAILABLE" }
    );
  }

  const startTime = performance.now();
  const prompt = buildReceiptScanPrompt(context);
  const answer = await askGemini({
    apiKey,
    contents: [
      { inlineData: { data: uint8ArrayToBase64(bytes), mimeType } },
      { text: prompt.userPrompt },
    ],
    context,
    hedgeMs: RECEIPT_HEDGE_MS,
    models,
    schema: RECEIPT_REPLY_SCHEMA,
    systemInstruction: prompt.systemInstruction,
  });
  if (!answer) {
    throw new VoicePipelineError(
      "Pemindaian foto struk sedang tidak bisa diakses. Coba ulangi beberapa saat lagi atau catat secara manual.",
      { status: 503, code: "RECEIPT_SCAN_UNAVAILABLE" }
    );
  }

  const { model, reply } = answer;
  const drafts = normalizeVoiceDrafts(reply.drafts, context, {
    isReceipt: true,
  });
  const unreadable =
    reply.summary ??
    "Foto belum terbaca sebagai struk atau nominal totalnya kurang jelas. Coba foto ulang di tempat terang atau catat manual.";
  return {
    categoryDrafts: [],
    drafts,
    latencyMs: Math.round(performance.now() - startTime),
    model,
    settlementDrafts: [],
    summary:
      drafts.length > 0
        ? `Berhasil membaca ${drafts.length} transaksi dari foto. Periksa detailnya sebelum disimpan, ya.`
        : sanitizeFriendlyCopy(unreadable),
    transcript: sanitizeFriendlyCopy(reply.receiptText ?? ""),
    walletDrafts: [],
  };
}
