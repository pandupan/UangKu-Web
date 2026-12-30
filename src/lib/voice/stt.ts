import {
  ALLOWED_AUDIO_EXTENSIONS,
  ALLOWED_AUDIO_MIME_TYPES,
  ALLOWED_RECEIPT_EXTENSIONS,
  ALLOWED_RECEIPT_MIME_TYPES,
  EMPTY_TRANSCRIPT_CODE,
  FALLBACK_WHISPER_MODEL,
  MAX_AUDIO_FILE_SIZE_BYTES,
  MAX_RECEIPT_IMAGE_BYTES,
  PRIMARY_WHISPER_MODEL,
  RECEIPT_EXTENSION_TO_MIME,
  STT_UNAVAILABLE_CODE,
  STT_UNAVAILABLE_MESSAGE,
  WHISPER_FINANCE_INITIAL_PROMPT,
} from "./constants";
import type { VoiceTranscribeResult, WhisperAiBinding } from "./types";
import { VoicePipelineError } from "./types";

const STT_UNAVAILABLE_ERROR_REGEX =
  /remote|local|offline|not available|unavailable|not enabled|unauthenticated|authentication|fetch failed|network|econnrefused|binding|stub|proxy|503|401|403/iu;

const WHISPER_PROMPT_ECHO_PREFIX = "SeaBank, BCA, Mandiri, Livin";

const CONTEXT_SIBANG_REGEX =
  /\b(?<prefix>bank|di|ke|dari|pakai|pake|nggo|make|dompet|rekening|saldo|uang|duit|transfer|tf)\s+(?:si\s*bang|sibang|sea\s*bang)\b/giu;

const TRANSCRIPT_PHONETIC_RULES: readonly {
  pattern: RegExp;
  replacement: string;
}[] = [
  {
    pattern:
      /\b(?:si\s*beng|sibeng|si\s*benk|sibenk|cibeng|si\s*bank|sibank|sebank|see\s*bank|sea\s*bank|sbank)\b/giu,
    replacement: "SeaBank",
  },
  {
    pattern:
      /\b(?:sopi\s*pei|sopipei|shopi\s*pei|shopi\s*pay|shopepay|syopi\s*pei|syopipei|sopei)\b/giu,
    replacement: "ShopeePay",
  },
  {
    pattern: /\b(?:go\s*pei|gopei|gopai|go\s*pai)\b/giu,
    replacement: "GoPay",
  },
  {
    pattern: /\b(?:besea|becea|be\s+ce\s+a)\b/giu,
    replacement: "BCA",
  },
  {
    pattern: /\b(?:lifin|liwin)\b/giu,
    replacement: "Livin",
  },
  {
    pattern: /\b(?:ling\s*aja|lingaja)\b/giu,
    replacement: "LinkAja",
  },
  {
    pattern: /\b(?:stok\s*bit|stokbit|stock\s*bit)\b/giu,
    replacement: "Stockbit",
  },
  {
    pattern: /\bblue\s+bca\b/giu,
    replacement: "blu BCA",
  },
  {
    pattern: /\b(?:speileter|s\s*pay\s*later)\b/giu,
    replacement: "SPayLater",
  },
  {
    pattern: /\bpeileter\b/giu,
    replacement: "Paylater",
  },
];

/**
 * Conservatively normalizes unambiguous Indonesian Whisper phonetic mishearings
 * for bank, e-wallet, investment, and paylater brands without altering slang
 * numerals such as "gopek" (500) or ordinary greetings such as "si bang Budi".
 */
export function normalizeIndonesianFinanceTranscript(
  transcript: string
): string {
  let result = transcript;
  for (const rule of TRANSCRIPT_PHONETIC_RULES) {
    result = result.replace(rule.pattern, rule.replacement);
  }
  result = result.replace(CONTEXT_SIBANG_REGEX, "$<prefix> SeaBank");
  return result;
}

/**
 * Encodes a byte buffer into a base64 string using fixed-size chunks
 * so large audio recordings never exceed call-stack limits.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x80_00;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function getBaseMimeType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() ?? "";
}

function getFileExtension(fileName?: string): string {
  if (!fileName) {
    return "";
  }
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex < 0 || dotIndex === fileName.length - 1) {
    return "";
  }
  return fileName.slice(dotIndex + 1).toLowerCase();
}

/**
 * Validates audio file type and size (max 10 MB) before in-memory STT.
 */
export function validateAudioUpload(params: {
  contentType: string;
  fileName?: string;
  size: number;
}): void {
  const { contentType, fileName, size } = params;

  if (size <= 0) {
    throw new VoicePipelineError(
      "Berkas audio kosong. Silakan rekam ulang suara kamu.",
      { status: 400, code: "EMPTY_AUDIO" }
    );
  }

  if (size > MAX_AUDIO_FILE_SIZE_BYTES) {
    throw new VoicePipelineError(
      "Ukuran rekaman audio melebihi batas maksimal 10 MB.",
      { status: 413, code: "AUDIO_TOO_LARGE" }
    );
  }

  const baseMime = getBaseMimeType(contentType);
  const ext = getFileExtension(fileName);
  const hasAllowedMime = ALLOWED_AUDIO_MIME_TYPES.has(baseMime);
  const hasGenericMimeWithAudioExt =
    (baseMime === "" || baseMime === "application/octet-stream") &&
    ALLOWED_AUDIO_EXTENSIONS.has(ext);

  if (!(hasAllowedMime || hasGenericMimeWithAudioExt)) {
    throw new VoicePipelineError(
      "Format audio tidak didukung. Gunakan WebM, MP4, OGG, WAV, atau MP3.",
      { status: 400, code: "UNSUPPORTED_AUDIO_FORMAT" }
    );
  }
}

/**
 * Validates receipt image file type and size (max 5 MB) before in-memory scan.
 * Returns the canonical MIME type for multimodal Gemini inlineData.
 */
export function validateReceiptImageUpload(params: {
  contentType: string;
  fileName?: string;
  size: number;
}): string {
  const { contentType, fileName, size } = params;

  if (size <= 0) {
    throw new VoicePipelineError(
      "Berkas foto struk kosong. Silakan ambil atau pilih ulang foto.",
      { status: 400, code: "EMPTY_RECEIPT_IMAGE" }
    );
  }

  if (size > MAX_RECEIPT_IMAGE_BYTES) {
    throw new VoicePipelineError(
      "Ukuran foto struk melebihi batas maksimal 5 MB.",
      { status: 413, code: "RECEIPT_IMAGE_TOO_LARGE" }
    );
  }

  const baseMime = getBaseMimeType(contentType);
  const ext = getFileExtension(fileName);

  if (ALLOWED_RECEIPT_MIME_TYPES.has(baseMime)) {
    return baseMime === "image/jpg" ? "image/jpeg" : baseMime;
  }

  if (
    (baseMime === "" || baseMime === "application/octet-stream") &&
    ALLOWED_RECEIPT_EXTENSIONS.has(ext)
  ) {
    return RECEIPT_EXTENSION_TO_MIME[ext] ?? "image/jpeg";
  }

  throw new VoicePipelineError(
    "Format foto tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.",
    { status: 400, code: "UNSUPPORTED_RECEIPT_FORMAT" }
  );
}

function isSttUnavailableFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return STT_UNAVAILABLE_ERROR_REGEX.test(message);
}

/**
 * Runs Stage 1 speech-to-text via Cloudflare Workers AI Whisper in memory.
 * Per ADR 0001, audio bytes are never stored in R2 or D1.
 *
 * Uses `@cf/openai/whisper-large-v3-turbo` (base64 input) as primary model
 * and falls back to `@cf/openai/whisper` (number[] input) if turbo fails.
 */
export async function transcribeAudioWithWorkersAI(params: {
  ai?: Ai | WhisperAiBinding | null;
  bytes: Uint8Array;
  language?: string;
}): Promise<VoiceTranscribeResult> {
  const { ai, bytes, language = "id" } = params;

  if (!ai || typeof ai.run !== "function") {
    throw new VoicePipelineError(STT_UNAVAILABLE_MESSAGE, {
      status: 503,
      code: STT_UNAVAILABLE_CODE,
    });
  }

  const startTime = performance.now();
  const binding = ai as WhisperAiBinding;

  let transcript = "";
  let usedModel: string = PRIMARY_WHISPER_MODEL;

  try {
    const base64Audio = uint8ArrayToBase64(bytes);
    const turboResult = await binding.run(PRIMARY_WHISPER_MODEL, {
      audio: base64Audio,
      language,
      task: "transcribe",
      initial_prompt: WHISPER_FINANCE_INITIAL_PROMPT,
    });
    transcript = turboResult.text?.trim() ?? "";
  } catch (turboError) {
    if (isSttUnavailableFailure(turboError)) {
      throw new VoicePipelineError(STT_UNAVAILABLE_MESSAGE, {
        status: 503,
        code: STT_UNAVAILABLE_CODE,
        cause: turboError,
      });
    }

    try {
      usedModel = FALLBACK_WHISPER_MODEL;
      const fallbackResult = await binding.run(FALLBACK_WHISPER_MODEL, {
        audio: Array.from(bytes),
      });
      transcript = fallbackResult.text?.trim() ?? "";
    } catch (fallbackError) {
      throw new VoicePipelineError(STT_UNAVAILABLE_MESSAGE, {
        status: 503,
        code: STT_UNAVAILABLE_CODE,
        cause: fallbackError,
      });
    }
  }

  if (
    transcript === WHISPER_FINANCE_INITIAL_PROMPT ||
    transcript.startsWith(WHISPER_PROMPT_ECHO_PREFIX)
  ) {
    transcript = "";
  }

  if (!transcript) {
    throw new VoicePipelineError(
      "Suara tidak terdeteksi atau terlalu pelan. Coba rekam ulang atau ketik catatan secara langsung.",
      { status: 422, code: EMPTY_TRANSCRIPT_CODE }
    );
  }

  return {
    transcript: normalizeIndonesianFinanceTranscript(transcript),
    provider: "cloudflare-whisper",
    model: usedModel,
    latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
  };
}
