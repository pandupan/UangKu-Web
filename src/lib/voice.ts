import type { Schema } from "@google/genai";
import { GoogleGenAI, Type } from "@google/genai";
import type { SplitModeValue, TransactionTypeValue } from "./accounting";
import { calculatePatunganSplit } from "./accounting";

// ============================================================================
// Constants & Model Identifiers
// ============================================================================

export const MAX_AUDIO_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_TRANSCRIPT_LENGTH = 2000;

export const PRIMARY_WHISPER_MODEL =
  "@cf/openai/whisper-large-v3-turbo" as const;
export const FALLBACK_WHISPER_MODEL = "@cf/openai/whisper" as const;
export const PRIMARY_GEMINI_MODEL = "gemini-2.5-flash" as const;
export const FALLBACK_GEMINI_MODEL = "gemini-2.0-flash" as const;
export const LOCAL_FALLBACK_MODEL = "local-fallback" as const;

export const STT_UNAVAILABLE_CODE = "STT_UNAVAILABLE" as const;
export const EMPTY_TRANSCRIPT_CODE = "EMPTY_TRANSCRIPT" as const;
export const STT_UNAVAILABLE_MESSAGE =
  "Transkripsi suara otomatis sedang tidak aktif saat ini. Kamu bisa langsung mengetik atau mengedit catatan di bawah.";

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/flac",
  "video/webm",
]);

const ALLOWED_AUDIO_EXTENSIONS = new Set([
  "webm",
  "mp4",
  "m4a",
  "ogg",
  "oga",
  "opus",
  "wav",
  "mp3",
  "aac",
  "flac",
]);

const VALID_TRANSACTION_TYPES = new Set<TransactionTypeValue>([
  "INCOME",
  "EXPENSE",
  "TRANSFER",
  "DEBT",
  "RECEIVABLE",
]);

const VALID_SPLIT_MODES = new Set<SplitModeValue>([
  "NONE",
  "EQUAL",
  "CUSTOM",
  "EACH_PAYS",
]);

// ============================================================================
// Top-Level Regular Expressions (Biome useTopLevelRegex & useNamedCaptureGroup)
// ============================================================================

const ISO_DATE_REGEX = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const NON_ALNUM_REGEX = /[^a-z0-9]+/gu;
const WHITESPACE_REGEX = /\s+/gu;
const MARKDOWN_FENCE_START_REGEX = /^```(?:json)?\s*/iu;
const MARKDOWN_FENCE_END_REGEX = /\s*```$/u;

const STT_UNAVAILABLE_ERROR_REGEX =
  /remote|local|offline|not available|unavailable|not enabled|unauthenticated|authentication|fetch failed|network|econnrefused|binding|stub|proxy|503|401|403/iu;

const CLAUSE_SPLIT_REGEX =
  /(?:[;\n]+|\s*,\s*(?:terus|trus|lalu|habis itu|abis itu|kemudian|selain itu|sama|dan|juga)\s+|\s+(?:terus|trus|lalu|habis itu|abis itu|kemudian|selain itu)\s+|\s*,\s+|\s+(?:sama|dan)\s+)/iu;

const STRIP_LEADING_CONNECTORS_REGEX =
  /^(?:tadi|barusan|terus|trus|lalu|habis itu|abis itu|kemudian|selain itu|sama|dan|juga|oh iya|eh)\s+/iu;

const CURRENCY_PREFIX_REGEX = /(?:rp\.?|idr)\s*/giu;
const CURRENCY_SUFFIX_REGEX = /,?\s*-$/u;
const THOUSAND_DOTS_REGEX = /^\d{1,3}(?:\.\d{3})+$/u;
const THOUSAND_COMMAS_REGEX = /^\d{1,3}(?:,\d{3})+$/u;
const PURE_DIGITS_REGEX = /^\d+$/u;
const UNIT_AMOUNT_REGEX =
  /(?<num>\d+(?:[.,]\d+)?)\s*(?<unit>juta|jt|ribu|rb|ratus|k)\b/giu;
const COMPOUND_JUTA_RIBU_REGEX =
  /(?<millions>\d+(?:[.,]\d+)?)\s*(?:juta|jt)\s+(?<tail>\d+(?:[.,]\d+)?)\s*(?:ribu|rb|ratus|k)?\b/iu;
const COMPOUND_RIBU_RATUS_REGEX =
  /(?<thousands>\d+(?:[.,]\d+)?)\s*(?:ribu|rb)\s+(?<remainder>\d{1,3})\b/iu;
const SLANG_AMOUNT_REGEX =
  /(?:(?<count>\d+(?:[.,]\d+)?|satu|se|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)\s+)?(?<slang>ceban|goceng|gopek|gope|seceng|goban|noban|cepek|cepe|gocap)(?:\s+(?<unit>ribu|rb))?\b/iu;
const SETENGAH_JUTA_REGEX =
  /(?:(?<whole>satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|\d+)\s+)?setengah\s+(?<unit>juta|jt|ribu|rb)\b/iu;
const FORMATTED_IDR_REGEX =
  /(?:rp\.?\s*)(?<amount>\d{1,3}(?:[.,]\d{3})+|\d+)(?:,-)?/giu;
const PLAIN_THOUSAND_REGEX = /\b(?<amount>\d{1,3}(?:\.\d{3})+)\b/gu;
const LARGE_INTEGER_REGEX = /\b(?<amount>\d{3,})\b/gu;
const WORD_AMOUNT_REGEX =
  /\b(?<words>(?:se(?:ratus|ribu|juta|puluh|belas)|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas)(?:\s+(?:belas|puluh|ratus|ribu|juta|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|se(?:ratus|ribu|juta|puluh|belas)))*)\b/giu;

const EQUAL_SPLIT_REGEX =
  /\b(?:50\s*[/-]\s*50|50\s+50|fifty\s+fifty|bagi\s+(?:dua|2|rata)|patungan\s+rata)\b/iu;
const PATUNGAN_KEYWORD_REGEX =
  /\b(?:patungan|split(?:\s+bill)?|bagi\s+(?:dua|2|rata)|50\s*[/-]\s*50|50\s+50)\b/iu;
const EACH_PAYS_KEYWORD_REGEX =
  /\b(?:masing[\s-]*masing|bayar\s+sendiri[\s-]*sendiri|sendiri[\s-]*sendiri|potong\s+dompet\s+berdua|potong\s+berdua|dompet\s+masing[\s-]*masing)\b/iu;
const EACH_PAYS_PER_PERSON_AFTER_REGEX =
  /\b(?:masing[\s-]*masing|per\s+orang|tiap\s+orang)\s+(?:bayar\s+|keluar\s+)?(?<eachAmount>(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|(?:ceban|goceng|goban|gocap|noban)\b)/iu;
const EACH_PAYS_PER_PERSON_BEFORE_REGEX =
  /(?<eachAmount>(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|(?:ceban|goceng|goban|gocap|noban)\b)\s+masing[\s-]*masing\b/iu;
const EM_DASH_REGEX = /\s*[—–]\s*/gu;
const COUPLE_KEYWORD_REGEX =
  /\b(?:pasangan|pacar|istri|suami|berdua|bareng pasangan|ruang pasangan|dompet bersama)\b/iu;
const PERCENT_SPLIT_REGEX =
  /(?<left>\d{1,2})\s*%?\s*(?:[/-]|\s+)\s*(?<right>\d{1,2})\s*%/iu;
const RATIO_SPLIT_REGEX =
  /(?:patungan|split)\s+(?<left>\d{1,2})\s*[/-]\s*(?<right>\d{1,2})\b/iu;
const CUSTOM_NAMED_SPLIT_REGEX =
  /(?:aku|saya|gue|gua|gw)\s+(?<payer>\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)?|\d{1,3}(?:\.\d{3})+)\s*(?:,|dan|sama)?\s*(?:dia|pasangan|pacar|istri|suami|[a-z]+)\s+(?<partner>\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)?|\d{1,3}(?:\.\d{3})+)/iu;

const DAYS_AGO_REGEX =
  /\b(?<count>\d+|dua|tiga|empat|lima)\s+hari\s+(?:lalu|yang\s+lalu)\b/iu;
const KEMARIN_LUSA_REGEX = /\bkemarin\s+lusa\b/iu;
const KEMARIN_REGEX = /\bkemarin\b/iu;

const TRANSFER_KEYWORD_REGEX =
  /\b(?:transfer|tf|pindah\s+saldo|pindahin|top\s*up|topup|isi\s+saldo|tarik\s+tunai|ambil\s+tunai|setor\s+tunai)\b/iu;
const TOPUP_KEYWORD_REGEX = /\b(?:top\s*up|topup|isi\s+saldo)\b/iu;
const TARIK_TUNAI_REGEX = /\b(?:tarik|ambil)\s+tunai\b/iu;
const SETOR_TUNAI_REGEX = /\bsetor\s+tunai\b/iu;
const DARI_PHRASE_REGEX =
  /\bdari\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:ke|buat|untuk|sebesar|nominal|\d)|$)/iu;
const KE_PHRASE_REGEX =
  /\bke\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|buat|untuk|sebesar|nominal|\d)|$)/iu;
const TOPUP_TARGET_REGEX =
  /\b(?:top\s*up|topup|isi\s+saldo)\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|sebesar|pakai|pake|\d)|$)/iu;

const INCOME_KEYWORD_REGEX =
  /\b(?:gaji|gajian|bonus|thr|hadiah|pemasukan|dapat\s+uang|dapet\s+uang|terima\s+uang|dikasih|refund|cashback|komisi|freelance|insentif|dividen|honor)\b/iu;
const PAYLATER_KEYWORD_REGEX =
  /\b(?<provider>paylater|spaylater|gopaylater|kredivo|akulaku|kasbon)\b/iu;
const PASSIVE_DEBT_REGEX = /\b(?:ditalangin|dibayarin)\b/iu;
const LEND_VERB_REGEX =
  /\b(?:piutang|minjemin|pinjemin|meminjamkan|pinjamkan|dipinjem|dipinjam|nalangin|talangin|menalangi)\b/iu;
const BORROW_VERB_REGEX = /\b(?:pinjem|pinjam|ngutang|hutang|utang)\b/iu;
const SELF_BORROW_REGEX =
  /\b(?:aku|saya|gue|gua|gw)\s+(?:pinjem|pinjam|ngutang|hutang|utang)\b/iu;
const OTHER_BORROW_REGEX =
  /\b(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\s+(?:pinjem|pinjam|ngutang|hutang|utang)\b/u;
const COUNTERPARTY_AFTER_VERB_REGEX =
  /\b(?:piutang|hutang|utang|ngutang|pinjem|pinjam|minjemin|pinjemin|meminjamkan|nalangin|talangin|menalangi|ditalangin|dibayarin)\s+(?:(?:ke|sama|dari|buat|untuk|uang|duit)\s+)*(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\b/iu;
const COUNTERPARTY_PREPOSITION_REGEX =
  /\b(?:dari|ke|sama)\s+(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\b/giu;

// ============================================================================
// Domain Types
// ============================================================================

export interface VoiceWalletContext {
  coupleSpaceId?: string | null;
  id: string;
  isSharedWithPartner?: boolean;
  name: string;
  type: "CASH" | "BANK" | "EWALLET" | "INVESTMENT" | "SHARED";
}

export interface VoiceCategoryContext {
  id: string;
  kind: "EXPENSE" | "INCOME";
  name: string;
}

export interface VoicePartnerContext {
  coupleSpaceId: string;
  defaultPartnerWalletId?: string | null;
  defaultPartnerWalletName?: string | null;
  partnerName: string | null;
  partnerUserId: string | null;
  partnerWallets?: readonly VoiceWalletContext[];
  spaceName?: string | null;
}

export interface VoiceCategorizationContext {
  categories: readonly VoiceCategoryContext[];
  clientDate?: string;
  partner?: VoicePartnerContext | null;
  wallets: readonly VoiceWalletContext[];
}

export interface VoiceDraftTransaction {
  amount: number;
  categoryId: string | null;
  categoryName: string | null;
  confidence: number;
  counterpartyName: string | null;
  date: string;
  description: string;
  isCoupleShared: boolean;
  partnerShareAmount: number | null;
  partnerWalletId: string | null;
  partnerWalletName: string | null;
  payerShareAmount: number | null;
  reasoning: string;
  splitMode: SplitModeValue;
  targetWalletId: string | null;
  tempId: string;
  type: TransactionTypeValue;
  walletId: string | null;
  walletName: string | null;
}

export interface VoiceCategorizeResult {
  drafts: VoiceDraftTransaction[];
  latencyMs: number;
  model: string;
  summary: string;
  transcript: string;
}

export interface VoiceTranscribeResult {
  latencyMs: number;
  model: string;
  provider: "cloudflare-whisper";
  transcript: string;
}

export interface RawVoiceDraft {
  amount?: number | string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  confidence?: number | null;
  counterpartyName?: string | null;
  date?: string | null;
  description?: string | null;
  isCoupleShared?: boolean | null;
  partnerShareAmount?: number | string | null;
  partnerWalletId?: string | null;
  partnerWalletName?: string | null;
  payerShareAmount?: number | string | null;
  reasoning?: string | null;
  splitMode?: string | null;
  targetWalletId?: string | null;
  targetWalletName?: string | null;
  tempId?: string | null;
  type?: string | null;
  walletId?: string | null;
  walletName?: string | null;
}

export interface WhisperAiBinding {
  run: {
    (
      model: "@cf/openai/whisper-large-v3-turbo",
      inputs: { audio: string; language?: string; task?: string }
    ): Promise<{ text?: string }>;
    (
      model: "@cf/openai/whisper",
      inputs: { audio: number[] }
    ): Promise<{ text?: string }>;
  };
}

export type VoiceErrorCode =
  | "AUDIO_TOO_LARGE"
  | "EMPTY_AUDIO"
  | "EMPTY_TRANSCRIPT"
  | "EMPTY_TRANSCRIPT_INPUT"
  | "STT_UNAVAILABLE"
  | "TRANSCRIPT_TOO_LONG"
  | "UNSUPPORTED_AUDIO_FORMAT"
  | "VOICE_VALIDATION_ERROR";

// ============================================================================
// Typed Pipeline Error (single class per Biome noExcessiveClassesPerFile)
// ============================================================================

export class VoicePipelineError extends Error {
  readonly code: VoiceErrorCode;
  readonly status: number;

  constructor(
    message: string,
    options: { cause?: unknown; code: VoiceErrorCode; status: number }
  ) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "VoicePipelineError";
    this.code = options.code;
    this.status = options.status;
  }
}

// ============================================================================
// Stage 1: Ephemeral Audio Validation & Cloudflare Workers AI Whisper STT
// ============================================================================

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

  if (!transcript) {
    throw new VoicePipelineError(
      "Suara tidak terdeteksi atau terlalu pelan. Coba rekam ulang atau ketik catatan secara langsung.",
      { status: 422, code: EMPTY_TRANSCRIPT_CODE }
    );
  }

  return {
    transcript,
    provider: "cloudflare-whisper",
    model: usedModel,
    latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
  };
}

// ============================================================================
// Date Helpers
// ============================================================================

function formatDateInJakarta(date: Date): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
    if (ISO_DATE_REGEX.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to UTC ISO string when timezone database is unavailable
  }
  return date.toISOString().slice(0, 10);
}

/**
 * Validates whether a string is a real YYYY-MM-DD calendar date.
 */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match?.groups) {
    return false;
  }
  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Resolves a safe YYYY-MM-DD reference date from an optional clientDate.
 */
export function resolveReferenceDate(
  clientDate?: string | null,
  now = new Date()
): string {
  if (clientDate) {
    const trimmed = clientDate.trim();
    const candidate = trimmed.length >= 10 ? trimmed.slice(0, 10) : trimmed;
    if (isValidIsoDate(candidate)) {
      return candidate;
    }
  }
  return formatDateInJakarta(now);
}

/**
 * Shifts a valid YYYY-MM-DD date string by a signed number of days.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = ISO_DATE_REGEX.exec(isoDate);
  if (!match?.groups) {
    return resolveReferenceDate(undefined);
  }
  const date = new Date(
    Date.UTC(
      Number(match.groups.year),
      Number(match.groups.month) - 1,
      Number(match.groups.day)
    )
  );
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

// ============================================================================
// Indonesian Slang & Number Amount Normalization
// ============================================================================

const INDONESIAN_NUMBER_WORDS: Readonly<Record<string, number>> = {
  se: 1,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
};

const FIXED_WORD_VALUES: Readonly<Record<string, number>> = {
  ...INDONESIAN_NUMBER_WORDS,
  seratus: 100,
};

const SCALE_WORD_MULTIPLIERS: Readonly<Record<string, number>> = {
  puluh: 10,
  ratus: 100,
};

const MAJOR_SCALE_WORDS: Readonly<Record<string, number>> = {
  seribu: 1000,
  ribu: 1000,
  sejuta: 1_000_000,
  juta: 1_000_000,
};

const SLANG_VALUES: Readonly<Record<string, number>> = {
  gopek: 500,
  gope: 500,
  seceng: 1000,
  goceng: 5000,
  ceban: 10_000,
  noban: 20_000,
  goban: 50_000,
  gocap: 50_000,
  cepek: 100,
  cepe: 100,
};

const UNIT_MULTIPLIERS: Readonly<Record<string, number>> = {
  ratus: 100,
  ribu: 1000,
  rb: 1000,
  k: 1000,
  juta: 1_000_000,
  jt: 1_000_000,
};

function parseDecimalNumber(token: string): number | null {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }
  if (THOUSAND_DOTS_REGEX.test(trimmed)) {
    return Number(trimmed.replaceAll(".", ""));
  }
  if (THOUSAND_COMMAS_REGEX.test(trimmed)) {
    return Number(trimmed.replaceAll(",", ""));
  }
  const value = Number(trimmed.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

interface WordAccumulator {
  group: number;
  total: number;
}

function applyIndonesianNumberToken(
  acc: WordAccumulator,
  token: string
): boolean {
  if (token === "belas") {
    acc.group = acc.group > 0 ? acc.group + 10 : 10;
    return true;
  }
  const majorScale = MAJOR_SCALE_WORDS[token];
  if (majorScale !== undefined) {
    acc.total += (acc.group || 1) * majorScale;
    acc.group = 0;
    return true;
  }
  const minorScale = SCALE_WORD_MULTIPLIERS[token];
  if (minorScale !== undefined) {
    acc.group = (acc.group || 1) * minorScale;
    return true;
  }
  const fixed = FIXED_WORD_VALUES[token];
  if (fixed !== undefined) {
    acc.group += fixed;
    return true;
  }
  return false;
}

function parseIndonesianNumberWords(phrase: string): number | null {
  const tokens = phrase
    .toLowerCase()
    .trim()
    .split(WHITESPACE_REGEX)
    .filter(Boolean);

  if (tokens.length === 0) {
    return null;
  }

  const acc: WordAccumulator = { total: 0, group: 0 };
  for (const token of tokens) {
    if (!applyIndonesianNumberToken(acc, token)) {
      return null;
    }
  }

  const result = acc.total + acc.group;
  return result > 0 ? Math.round(result) : null;
}

function parseMultiplierWord(word: string | undefined): number {
  if (!word) {
    return 1;
  }
  const lower = word.toLowerCase();
  if (lower in INDONESIAN_NUMBER_WORDS) {
    return INDONESIAN_NUMBER_WORDS[lower];
  }
  const parsed = parseDecimalNumber(lower);
  return parsed !== null && parsed > 0 ? parsed : 1;
}

function parseSlangAmountText(text: string): number | null {
  const setengahMatch = SETENGAH_JUTA_REGEX.exec(text);
  if (setengahMatch?.groups) {
    const { whole, unit: rawUnit } = setengahMatch.groups;
    const unit = rawUnit?.toLowerCase() ?? "juta";
    const wholePart = whole ? parseMultiplierWord(whole) : 0;
    const multiplier = UNIT_MULTIPLIERS[unit] ?? 1_000_000;
    return Math.round((wholePart + 0.5) * multiplier);
  }

  const slangMatch = SLANG_AMOUNT_REGEX.exec(text);
  if (slangMatch?.groups) {
    const {
      count: countToken,
      slang: rawSlang,
      unit: rawUnit,
    } = slangMatch.groups;
    const base = SLANG_VALUES[rawSlang?.toLowerCase() ?? ""];
    if (base) {
      const count = parseMultiplierWord(countToken);
      const trailingUnit = rawUnit?.toLowerCase();
      const unitScale =
        trailingUnit && base < 1000 ? (UNIT_MULTIPLIERS[trailingUnit] ?? 1) : 1;
      return Math.round(count * base * unitScale);
    }
  }

  return null;
}

function sumUnitAmounts(text: string): number | null {
  UNIT_AMOUNT_REGEX.lastIndex = 0;
  let unitSum = 0;
  let match = UNIT_AMOUNT_REGEX.exec(text);
  while (match !== null) {
    const num = parseDecimalNumber(match.groups?.num ?? "");
    const mult = UNIT_MULTIPLIERS[match.groups?.unit?.toLowerCase() ?? ""];
    if (num !== null && mult) {
      unitSum += Math.round(num * mult);
    }
    match = UNIT_AMOUNT_REGEX.exec(text);
  }
  return unitSum > 0 ? unitSum : null;
}

function parseCompoundNumericAmount(text: string): number | null {
  const jutaRibu = COMPOUND_JUTA_RIBU_REGEX.exec(text);
  if (jutaRibu?.groups) {
    const millions = parseDecimalNumber(jutaRibu.groups.millions ?? "");
    const tail = parseDecimalNumber(jutaRibu.groups.tail ?? "");
    if (millions !== null && tail !== null) {
      const tailValue = tail < 1000 ? tail * 1000 : tail;
      return Math.round(millions * 1_000_000 + tailValue);
    }
  }

  const ribuRatus = COMPOUND_RIBU_RATUS_REGEX.exec(text);
  if (ribuRatus?.groups) {
    const thousands = parseDecimalNumber(ribuRatus.groups.thousands ?? "");
    const remainder = parseDecimalNumber(ribuRatus.groups.remainder ?? "");
    if (thousands !== null && remainder !== null) {
      return Math.round(thousands * 1000 + remainder);
    }
  }

  return sumUnitAmounts(text);
}

function toPositiveSafeInt(value: number): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  const rounded = Math.round(value);
  return Number.isSafeInteger(rounded) && rounded > 0 ? rounded : null;
}

function parseDirectNumericString(cleaned: string): number | null {
  if (PURE_DIGITS_REGEX.test(cleaned)) {
    return toPositiveSafeInt(Number(cleaned));
  }
  if (THOUSAND_DOTS_REGEX.test(cleaned)) {
    return toPositiveSafeInt(Number(cleaned.replaceAll(".", "")));
  }
  if (THOUSAND_COMMAS_REGEX.test(cleaned)) {
    return toPositiveSafeInt(Number(cleaned.replaceAll(",", "")));
  }
  return null;
}

/**
 * Parses Indonesian monetary amounts (plain IDR, formatted Rupiah, unit suffixes
 * like `25rb` / `1,5jt` / `50k`, slang like `ceban` / `goceng` / `gopek`, and
 * Indonesian number words like `lima puluh ribu`) into a positive integer IDR.
 */
export function parseIndonesianAmount(
  raw: string | number | null | undefined
): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === "number") {
    return toPositiveSafeInt(raw);
  }

  const cleaned = raw
    .trim()
    .replace(CURRENCY_PREFIX_REGEX, "")
    .replace(CURRENCY_SUFFIX_REGEX, "")
    .replace(WHITESPACE_REGEX, " ")
    .trim();

  if (!cleaned) {
    return null;
  }

  return (
    parseDirectNumericString(cleaned) ??
    parseSlangAmountText(cleaned) ??
    parseCompoundNumericAmount(cleaned) ??
    parseIndonesianNumberWords(cleaned)
  );
}

function extractAmountFromClause(clause: string): number | null {
  const directStructured =
    parseSlangAmountText(clause) ?? parseCompoundNumericAmount(clause);
  if (directStructured !== null && directStructured > 0) {
    return directStructured;
  }

  FORMATTED_IDR_REGEX.lastIndex = 0;
  const formattedMatch = FORMATTED_IDR_REGEX.exec(clause);
  if (formattedMatch?.groups?.amount) {
    const parsed = parseIndonesianAmount(formattedMatch.groups.amount);
    if (parsed !== null) {
      return parsed;
    }
  }

  PLAIN_THOUSAND_REGEX.lastIndex = 0;
  const plainThousand = PLAIN_THOUSAND_REGEX.exec(clause);
  if (plainThousand?.groups?.amount) {
    const parsed = parseIndonesianAmount(plainThousand.groups.amount);
    if (parsed !== null) {
      return parsed;
    }
  }

  WORD_AMOUNT_REGEX.lastIndex = 0;
  let wordMatch = WORD_AMOUNT_REGEX.exec(clause);
  while (wordMatch !== null) {
    const parsed = parseIndonesianNumberWords(wordMatch.groups?.words ?? "");
    if (parsed !== null && parsed >= 500) {
      return parsed;
    }
    wordMatch = WORD_AMOUNT_REGEX.exec(clause);
  }

  LARGE_INTEGER_REGEX.lastIndex = 0;
  const integerMatch = LARGE_INTEGER_REGEX.exec(clause);
  if (integerMatch?.groups?.amount) {
    return toPositiveSafeInt(Number(integerMatch.groups.amount));
  }

  return null;
}

// ============================================================================
// Wallet & Category Matching Helpers
// ============================================================================

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(NON_ALNUM_REGEX, " ").trim();
}

function compactKey(value: string): string {
  return value.toLowerCase().replace(NON_ALNUM_REGEX, "");
}

function getDefaultWallet(
  wallets: readonly VoiceWalletContext[]
): VoiceWalletContext | null {
  if (wallets.length === 0) {
    return null;
  }
  const tunai = wallets.find((w) => normalizeKey(w.name) === "tunai");
  if (tunai) {
    return tunai;
  }
  const personal = wallets.find((w) => w.type !== "SHARED");
  return personal ?? wallets[0] ?? null;
}

function matchWalletByIdOrName(
  wallets: readonly VoiceWalletContext[],
  walletId?: string | null,
  walletName?: string | null,
  excludeWalletId?: string | null
): VoiceWalletContext | null {
  const candidates = excludeWalletId
    ? wallets.filter((w) => w.id !== excludeWalletId)
    : wallets;

  if (walletId) {
    const exactId = candidates.find((w) => w.id === walletId);
    if (exactId) {
      return exactId;
    }
  }

  if (!walletName) {
    return null;
  }

  const targetNorm = normalizeKey(walletName);
  const targetCompact = compactKey(walletName);
  if (!targetNorm) {
    return null;
  }

  if (
    targetNorm === "cash" ||
    targetNorm === "uang tunai" ||
    targetNorm === "tunai" ||
    targetNorm === "dompet tunai"
  ) {
    const cashWallet = candidates.find(
      (w) => normalizeKey(w.name) === "tunai" || w.type === "CASH"
    );
    if (cashWallet) {
      return cashWallet;
    }
  }

  if (targetNorm.includes("dompet bersama") || targetNorm === "bersama") {
    const sharedWallet = candidates.find((w) => w.type === "SHARED");
    if (sharedWallet) {
      return sharedWallet;
    }
  }

  const exactName = candidates.find(
    (w) =>
      normalizeKey(w.name) === targetNorm ||
      compactKey(w.name) === targetCompact
  );
  if (exactName) {
    return exactName;
  }

  const partialMatch = candidates.find((w) => {
    const nameNorm = normalizeKey(w.name);
    const nameCompact = compactKey(w.name);
    return (
      nameNorm.includes(targetNorm) ||
      targetNorm.includes(nameNorm) ||
      (targetCompact.length >= 3 &&
        (nameCompact.includes(targetCompact) ||
          targetCompact.includes(nameCompact)))
    );
  });

  return partialMatch ?? null;
}

function findWalletMentionedInText(
  text: string,
  wallets: readonly VoiceWalletContext[],
  excludeWalletId?: string | null
): VoiceWalletContext | null {
  const textNorm = ` ${normalizeKey(text)} `;
  const textCompact = compactKey(text);
  const sorted = [...wallets]
    .filter((w) => w.id !== excludeWalletId)
    .sort((a, b) => b.name.length - a.name.length);

  for (const wallet of sorted) {
    const nameNorm = normalizeKey(wallet.name);
    const nameCompact = compactKey(wallet.name);
    if (
      (nameNorm.length >= 2 && textNorm.includes(` ${nameNorm} `)) ||
      (nameCompact.length >= 4 && textCompact.includes(nameCompact))
    ) {
      return wallet;
    }
  }

  if (textNorm.includes(" cash ") || textNorm.includes(" uang tunai ")) {
    return (
      sorted.find(
        (w) => normalizeKey(w.name) === "tunai" || w.type === "CASH"
      ) ?? null
    );
  }

  if (textNorm.includes(" dompet bersama ")) {
    return sorted.find((w) => w.type === "SHARED") ?? null;
  }

  return null;
}

const EXPENSE_CATEGORY_KEYWORDS: readonly {
  categoryName: string;
  keywords: readonly string[];
}[] = [
  {
    categoryName: "Makan & Minum",
    keywords: [
      "makan",
      "minum",
      "kopi",
      "coffee",
      "teh",
      "boba",
      "nasi",
      "bakso",
      "mie",
      "ayam",
      "sate",
      "warteg",
      "sarapan",
      "lunch",
      "dinner",
      "jajan",
      "cemilan",
      "snack",
      "cafe",
      "kafe",
      "resto",
      "restoran",
      "gofood",
      "grabfood",
      "shopeefood",
      "roti",
      "eskrim",
      "es krim",
      "susu",
    ],
  },
  {
    categoryName: "Transportasi",
    keywords: [
      "ojol",
      "gojek",
      "goride",
      "gocar",
      "grab",
      "maxim",
      "taxi",
      "taksi",
      "bensin",
      "pertalite",
      "pertamax",
      "bbm",
      "parkir",
      "tol",
      "etoll",
      "kereta",
      "krl",
      "mrt",
      "lrt",
      "transjakarta",
      "bus",
      "angkot",
      "tiket pesawat",
      "ongkos",
      "servis motor",
      "servis mobil",
    ],
  },
  {
    categoryName: "Belanja",
    keywords: [
      "belanja",
      "indomaret",
      "alfamart",
      "supermarket",
      "minimarket",
      "tokopedia",
      "shopee",
      "lazada",
      "blibli",
      "baju",
      "celana",
      "sepatu",
      "tas",
      "skincare",
      "sabun",
      "shampo",
      "galon",
      "sembako",
      "groceries",
      "perlengkapan",
    ],
  },
  {
    categoryName: "Tagihan",
    keywords: [
      "tagihan",
      "listrik",
      "pln",
      "token",
      "air",
      "pdam",
      "internet",
      "wifi",
      "indihome",
      "pulsa",
      "paket data",
      "kuota",
      "kos",
      "kost",
      "sewa",
      "kontrakan",
      "ipl",
      "bpjs",
      "asuransi",
      "cicilan",
      "pajak",
      "langganan",
    ],
  },
  {
    categoryName: "Hiburan",
    keywords: [
      "hiburan",
      "nonton",
      "bioskop",
      "xxi",
      "cgv",
      "netflix",
      "spotify",
      "youtube",
      "game",
      "steam",
      "karaoke",
      "konser",
      "liburan",
      "wisata",
      "hotel",
      "nongkrong",
      "billiard",
      "bowling",
    ],
  },
  {
    categoryName: "Kesehatan",
    keywords: [
      "kesehatan",
      "obat",
      "apotek",
      "dokter",
      "klinik",
      "rumah sakit",
      "rs",
      "vitamin",
      "suplemen",
      "lab",
      "cek darah",
      "gigi",
      "gym",
      "olahraga",
    ],
  },
];

const INCOME_CATEGORY_KEYWORDS: readonly {
  categoryName: string;
  keywords: readonly string[];
}[] = [
  {
    categoryName: "Gaji",
    keywords: ["gaji", "gajian", "salary", "bulanan", "upah", "honor"],
  },
  {
    categoryName: "Bonus",
    keywords: [
      "bonus",
      "thr",
      "insentif",
      "komisi",
      "freelance",
      "proyek",
      "project",
      "lembur",
    ],
  },
  {
    categoryName: "Hadiah",
    keywords: ["hadiah", "kado", "angpao", "dikasih", "pemberian", "cashback"],
  },
];

function matchCategory(params: {
  categories: readonly VoiceCategoryContext[];
  categoryId?: string | null;
  categoryName?: string | null;
  description: string;
  type: TransactionTypeValue;
}): VoiceCategoryContext | null {
  const { categories, categoryId, categoryName, description, type } = params;

  if (type !== "EXPENSE" && type !== "INCOME") {
    return null;
  }

  const kind = type === "INCOME" ? "INCOME" : "EXPENSE";
  const scoped = categories.filter((c) => c.kind === kind);
  if (scoped.length === 0) {
    return null;
  }

  if (categoryId) {
    const exactId = scoped.find((c) => c.id === categoryId);
    if (exactId) {
      return exactId;
    }
  }

  if (categoryName) {
    const targetNorm = normalizeKey(categoryName);
    const exactName = scoped.find((c) => normalizeKey(c.name) === targetNorm);
    if (exactName) {
      return exactName;
    }
    const partial = scoped.find((c) => {
      const candNorm = normalizeKey(c.name);
      return (
        targetNorm.length >= 3 &&
        (candNorm.includes(targetNorm) || targetNorm.includes(candNorm))
      );
    });
    if (partial) {
      return partial;
    }
  }

  const textNorm = ` ${normalizeKey(description)} `;
  const rules =
    kind === "INCOME" ? INCOME_CATEGORY_KEYWORDS : EXPENSE_CATEGORY_KEYWORDS;

  for (const rule of rules) {
    const hit = rule.keywords.some((kw) => textNorm.includes(` ${kw} `));
    if (hit) {
      const matched = scoped.find(
        (c) => normalizeKey(c.name) === normalizeKey(rule.categoryName)
      );
      if (matched) {
        return matched;
      }
    }
  }

  const fallbackLainnya = scoped.find(
    (c) => normalizeKey(c.name) === "lainnya"
  );
  return fallbackLainnya ?? scoped[0] ?? null;
}

// ============================================================================
// Prompt Builder & Gemini Structured Output Schema
// ============================================================================

const GEMINI_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description:
        "Ringkasan hangat dan sederhana 1 kalimat dalam Bahasa Indonesia sehari-hari tanpa istilah teknis dan tanpa tanda pisah panjang.",
    },
    drafts: {
      type: Type.ARRAY,
      description:
        "Daftar draf catatan transaksi. Pecah menjadi beberapa item terpisah jika transkrip menyebut lebih dari satu transaksi.",
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            enum: ["INCOME", "EXPENSE", "TRANSFER", "DEBT", "RECEIVABLE"],
            description:
              "Jenis transaksi: EXPENSE (pengeluaran/beli/bayar/patungan/bayar masing-masing), INCOME (pemasukan/gajian/bonus), TRANSFER (pindah dana antar dompet sendiri/top up/tarik tunai), DEBT (pengguna berhutang ke orang lain/paylater), RECEIVABLE (orang lain meminjam dari pengguna atau pengguna menalangi orang lain).",
          },
          amount: {
            type: Type.INTEGER,
            description:
              "Nominal total dalam bilangan bulat positif IDR (contoh: 25000 untuk 25rb, 100000 untuk jajan berdua masing-masing 50rb, 1500000 untuk 1,5jt).",
          },
          description: {
            type: Type.STRING,
            description:
              "Deskripsi singkat dan rapi dalam Bahasa Indonesia (contoh: 'Beli kopi susu', 'Jajan berdua pasangan').",
          },
          date: {
            type: Type.STRING,
            description:
              "Tanggal transaksi format YYYY-MM-DD sesuai tanggal referensi dan keterangan waktu (tadi/hari ini/kemarin).",
          },
          walletId: {
            type: Type.STRING,
            nullable: true,
            description:
              "ID Dompet asal persis dari daftar Dompet pengguna jika cocok, atau null jika tidak disebutkan.",
          },
          walletName: {
            type: Type.STRING,
            nullable: true,
            description:
              "Nama Dompet asal yang disebutkan pengguna atau nama Dompet yang cocok.",
          },
          targetWalletId: {
            type: Type.STRING,
            nullable: true,
            description:
              "Khusus TRANSFER: ID Dompet tujuan persis dari daftar Dompet pengguna. Untuk selain TRANSFER wajib null.",
          },
          targetWalletName: {
            type: Type.STRING,
            nullable: true,
            description:
              "Khusus TRANSFER: nama Dompet tujuan jika disebutkan. Untuk selain TRANSFER wajib null.",
          },
          partnerWalletId: {
            type: Type.STRING,
            nullable: true,
            description:
              "Khusus splitMode EACH_PAYS: ID Dompet pasangan dari daftar Dompet pasangan jika tersedia, atau null untuk selain EACH_PAYS.",
          },
          partnerWalletName: {
            type: Type.STRING,
            nullable: true,
            description:
              "Khusus splitMode EACH_PAYS: nama Dompet pasangan jika disebutkan atau cocok, atau null untuk selain EACH_PAYS.",
          },
          categoryId: {
            type: Type.STRING,
            nullable: true,
            description:
              "ID Kategori persis dari daftar Kategori pengguna (khusus EXPENSE atau INCOME). Wajib null untuk TRANSFER/DEBT/RECEIVABLE.",
          },
          categoryName: {
            type: Type.STRING,
            nullable: true,
            description:
              "Nama Kategori yang cocok dari daftar Kategori pengguna.",
          },
          isCoupleShared: {
            type: Type.BOOLEAN,
            description:
              "true jika transaksi untuk Ruang Pasangan, Patungan, Bayar Masing-Masing, atau Dompet Bersama, false selain itu.",
          },
          splitMode: {
            type: Type.STRING,
            enum: ["NONE", "EQUAL", "CUSTOM", "EACH_PAYS"],
            description:
              "Khusus EXPENSE bersama pasangan: EACH_PAYS jika masing-masing bayar dari dompet sendiri tanpa hutang, EQUAL untuk talangan patungan 50/50, CUSTOM untuk talangan porsi kustom, NONE untuk transaksi non-patungan.",
          },
          payerShareAmount: {
            type: Type.INTEGER,
            nullable: true,
            description:
              "Porsi pembayar dalam IDR bulat jika splitMode EQUAL, CUSTOM, atau EACH_PAYS, null jika NONE.",
          },
          partnerShareAmount: {
            type: Type.INTEGER,
            nullable: true,
            description:
              "Porsi pasangan dalam IDR bulat jika splitMode EQUAL, CUSTOM, atau EACH_PAYS, null jika NONE.",
          },
          counterpartyName: {
            type: Type.STRING,
            nullable: true,
            description:
              "Nama pihak lawan untuk DEBT/RECEIVABLE (misal 'Budi') atau nama pasangan untuk transaksi bersama, atau null jika tidak ada.",
          },
          confidence: {
            type: Type.NUMBER,
            description: "Tingkat keyakinan ekstraksi antara 0.0 hingga 1.0.",
          },
          reasoning: {
            type: Type.STRING,
            description:
              "Penjelasan ramah dan ringkas 1 kalimat dalam Bahasa Indonesia sehari-hari tanpa istilah teknis dan tanpa tanda pisah panjang.",
          },
        },
        required: [
          "type",
          "amount",
          "description",
          "date",
          "isCoupleShared",
          "splitMode",
          "confidence",
          "reasoning",
        ],
      },
    },
  },
  required: ["summary", "drafts"],
};

/**
 * Builds the Indonesian finance system instruction and user prompt for Gemini Flash.
 */
export function buildVoiceCategorizationPrompt(
  transcript: string,
  context: VoiceCategorizationContext
): { systemInstruction: string; userPrompt: string } {
  const referenceDate = resolveReferenceDate(context.clientDate);

  const walletLines =
    context.wallets.length > 0
      ? context.wallets
          .map(
            (w) =>
              `- id: "${w.id}", nama: "${w.name}", tipe: ${w.type}${
                w.type === "SHARED" || w.isSharedWithPartner
                  ? " (dibagikan di Ruang Pasangan)"
                  : ""
              }`
          )
          .join("\n")
      : "- (Belum ada Dompet terdaftar)";

  const expenseCategories = context.categories.filter(
    (c) => c.kind === "EXPENSE"
  );
  const incomeCategories = context.categories.filter(
    (c) => c.kind === "INCOME"
  );

  const categoryLines = [
    "Kategori Pengeluaran (EXPENSE):",
    ...(expenseCategories.length > 0
      ? expenseCategories.map((c) => `- id: "${c.id}", nama: "${c.name}"`)
      : ["- (Kosong)"]),
    "Kategori Pemasukan (INCOME):",
    ...(incomeCategories.length > 0
      ? incomeCategories.map((c) => `- id: "${c.id}", nama: "${c.name}"`)
      : ["- (Kosong)"]),
  ].join("\n");

  const partnerWalletLines =
    context.partner?.partnerWallets && context.partner.partnerWallets.length > 0
      ? [
          "Daftar Dompet Pasangan (khusus mode bayar masing-masing EACH_PAYS):",
          ...context.partner.partnerWallets.map(
            (w) => `- id: "${w.id}", nama: "${w.name}", tipe: ${w.type}`
          ),
        ].join("\n")
      : "";

  const partnerLine = context.partner
    ? `Pengguna memiliki Ruang Pasangan aktif (coupleSpaceId: "${context.partner.coupleSpaceId}", nama ruang: "${context.partner.spaceName ?? "Ruang Pasangan"}", nama pasangan: "${context.partner.partnerName ?? "Pasangan"}").`
    : "Pengguna belum terhubung ke Ruang Pasangan aktif (tetap deteksi Patungan atau bayar masing-masing jika disebutkan agar pengguna bisa meninjau di kartu konfirmasi).";

  const systemInstruction = [
    "Kamu adalah asisten pencatatan keuangan UangKU berbahasa Indonesia yang ramah dan ringkas.",
    "Tugasmu adalah mengubah catatan suara santai Bahasa Indonesia menjadi draf transaksi terstruktur dalam JSON sesuai skema.",
    "",
    "ATURAN WAJIB:",
    "1. Mata uang selalu Rupiah (IDR) bilangan bulat positif tanpa desimal. Pahami angka slang Indonesia:",
    "   - 'rb'/'ribu'/'k' = x1.000 (contoh: 25rb = 25000, 12,5k = 12500)",
    "   - 'jt'/'juta' = x1.000.000 (contoh: 1,5jt = 1500000, setengah juta = 500000)",
    "   - 'ceban' = 10000, 'goceng' = 5000, 'gopek' = 500, 'seceng' = 1000, 'noban' = 20000, 'goban' = 50000, 'cepek' = 100",
    "2. Multi-transaksi: Jika satu kalimat berisi lebih dari satu transaksi (dipisahkan 'terus', 'lalu', 'sama', 'dan', koma, dll.), ekstrak SEMUANYA sebagai item terpisah dalam array `drafts`.",
    "3. Pemilihan jenis transaksi:",
    "   - EXPENSE: beli, bayar, makan, minum, jajan, ongkos, belanja, tagihan, atau pengeluaran bersama pasangan.",
    "   - INCOME: gajian, gaji, bonus, hadiah, refund, cashback, dapat/terima uang.",
    "   - TRANSFER: pindah dana antar Dompet milik sendiri, 'top up' e-wallet dari bank, 'tarik tunai' (Bank -> Tunai), 'setor tunai' (Tunai -> Bank). Isi walletId (asal) dan targetWalletId (tujuan).",
    "   - DEBT (Hutang): pengguna yang berhutang/meminjam dari orang lain atau pakai paylater (contoh: 'aku pinjem 50rb dari Budi', 'hutang ke Rina 30rb', 'paylater 100rb').",
    "   - RECEIVABLE (Piutang): orang lain meminjam dari pengguna atau pengguna menalangi orang lain (contoh: 'Budi pinjem 50rb', 'minjemin Andi 100rb', 'nalangin Dika 75rb').",
    "4. Patungan dan Bayar Masing-Masing bersama pasangan:",
    "   - Bayar Masing-Masing (EACH_PAYS): Jika menyebut 'masing-masing 50rb', 'bayar sendiri-sendiri', 'bayar masing-masing', atau 'potong dompet berdua' -> type='EXPENSE', isCoupleShared=true, splitMode='EACH_PAYS'.",
    "     PENTING: Jika pengguna menyebut nominal per orang seperti 'jajan berdua masing-masing 50rb', maka amount total = 100000, payerShareAmount = 50000, partnerShareAmount = 50000! Isi partnerWalletId dengan dompet pasangan pertama jika tersedia.",
    "   - Patungan Talangan 50/50 (EQUAL): Jika menyebut 'patungan', 'split', '50 50', '50/50', 'bagi dua', 'bagi rata' (satu orang bayar dulu) -> type='EXPENSE', isCoupleShared=true, splitMode='EQUAL', payerShareAmount + partnerShareAmount == amount.",
    "   - Patungan Porsi Kustom (CUSTOM): Jika menyebut porsi khusus (misal 'aku 60rb dia 40rb' atau '70/30') -> splitMode='CUSTOM' dengan porsi bulat yang totalnya persis sama dengan amount.",
    "   - Isi counterpartyName dengan nama pasangan jika diketahui.",
    "5. Dompet & Kategori:",
    "   - Gunakan HANYA id Dompet dan id Kategori yang tersedia di konteks pengguna; JANGAN mengarang ID.",
    "   - Jika Dompet tidak disebutkan pada EXPENSE/INCOME/RECEIVABLE, pilih Dompet 'Tunai' atau Dompet pertama pengguna.",
    "   - Untuk DEBT (Hutang), set walletId=null dan walletName=null karena Hutang tidak mengubah saldo Dompet saat dicatat.",
    "   - Untuk TRANSFER/DEBT/RECEIVABLE, set categoryId=null dan categoryName=null.",
    "   - Jika Kategori tidak jelas pada EXPENSE/INCOME, gunakan Kategori 'Lainnya' dengan kind yang sesuai.",
    "6. Tanggal: gunakan tanggal referensi YYYY-MM-DD. 'tadi'/'hari ini' = tanggal referensi; 'kemarin' = -1 hari; 'kemarin lusa'/'2 hari lalu' = -2 hari.",
    "7. Jika transkrip tidak mengandung informasi keuangan sama sekali, kembalikan drafts: [] dan jelaskan singkat di summary.",
    "8. Gaya bahasa summary & reasoning: Gunakan Bahasa Indonesia sehari-hari yang hangat, singkat, dan ramah. JANGAN gunakan tanda pisah panjang (em dash), JANGAN gunakan kata teknis seperti AI, Gemini, model, parser, JSON, atau fallback.",
  ].join("\n");

  const userPrompt = [
    `Tanggal referensi (hari ini): ${referenceDate}`,
    "",
    "Daftar Dompet pengguna:",
    walletLines,
    "",
    categoryLines,
    "",
    partnerLine,
    ...(partnerWalletLines ? ["", partnerWalletLines] : []),
    "",
    `Transkrip Catatan Suara: """${transcript.trim()}"""`,
  ].join("\n");

  return { systemInstruction, userPrompt };
}

// ============================================================================
// Strict TypeScript Post-Processing & Normalization
// ============================================================================

function clampConfidence(
  value: number | null | undefined,
  fallback = 0.85
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * 100) / 100;
}

function normalizeDraftType(rawType?: string | null): TransactionTypeValue {
  const upper = rawType?.trim().toUpperCase() as
    | TransactionTypeValue
    | undefined;
  if (upper && VALID_TRANSACTION_TYPES.has(upper)) {
    return upper;
  }
  return "EXPENSE";
}

function normalizeSplitMode(rawMode?: string | null): SplitModeValue {
  const upper = rawMode?.trim().toUpperCase() as SplitModeValue | undefined;
  if (upper && VALID_SPLIT_MODES.has(upper)) {
    return upper;
  }
  return "NONE";
}

function normalizeDraftDate(
  rawDate: string | null | undefined,
  referenceDate: string
): string {
  if (rawDate) {
    const candidate = rawDate.trim().slice(0, 10);
    if (isValidIsoDate(candidate)) {
      return candidate;
    }
  }
  return referenceDate;
}

function parseOptionalShare(
  value: number | string | null | undefined
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }
    const rounded = Math.round(value);
    return Number.isSafeInteger(rounded) && rounded >= 0 ? rounded : null;
  }
  const trimmed = value.trim();
  if (trimmed === "0") {
    return 0;
  }
  return parseIndonesianAmount(trimmed);
}

function sanitizeFriendlyCopy(text: string): string {
  return text.replace(EM_DASH_REGEX, ", ").trim();
}

function computeEachPaysSharesForDraft(
  amount: number,
  rawPayerShare: number | string | null | undefined,
  rawPartnerShare: number | string | null | undefined
) {
  const payerShare = parseOptionalShare(rawPayerShare);
  const partnerShare = parseOptionalShare(rawPartnerShare);

  if (
    payerShare !== null &&
    partnerShare !== null &&
    payerShare + partnerShare === amount
  ) {
    return calculatePatunganSplit(
      amount,
      "EACH_PAYS",
      payerShare,
      partnerShare
    );
  }
  if (payerShare !== null && payerShare <= amount) {
    return calculatePatunganSplit(amount, "EACH_PAYS", payerShare, null);
  }
  if (partnerShare !== null && partnerShare <= amount) {
    return calculatePatunganSplit(amount, "EACH_PAYS", null, partnerShare);
  }
  return calculatePatunganSplit(amount, "EACH_PAYS");
}

function resolveDraftSplit(params: {
  amount: number;
  isCoupleShared: boolean;
  partnerName: string | null;
  rawCounterpartyName: string | null;
  rawPartnerShare: number | string | null | undefined;
  rawPayerShare: number | string | null | undefined;
  rawSplitMode: SplitModeValue;
  type: TransactionTypeValue;
}): {
  counterpartyName: string | null;
  isCoupleShared: boolean;
  partnerShareAmount: number | null;
  payerShareAmount: number | null;
  splitAdjustmentNote: string | null;
  splitMode: SplitModeValue;
} {
  const {
    amount,
    isCoupleShared,
    partnerName,
    rawCounterpartyName,
    rawPartnerShare,
    rawPayerShare,
    rawSplitMode,
    type,
  } = params;

  if (type !== "EXPENSE" || rawSplitMode === "NONE") {
    return {
      isCoupleShared,
      splitMode: "NONE",
      payerShareAmount: null,
      partnerShareAmount: null,
      counterpartyName: rawCounterpartyName,
      splitAdjustmentNote: null,
    };
  }

  const counterpartyName = rawCounterpartyName ?? partnerName ?? null;

  if (rawSplitMode === "EACH_PAYS") {
    const split = computeEachPaysSharesForDraft(
      amount,
      rawPayerShare,
      rawPartnerShare
    );
    return {
      isCoupleShared: true,
      splitMode: "EACH_PAYS",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyName,
      splitAdjustmentNote: null,
    };
  }

  if (rawSplitMode === "EQUAL") {
    const split = calculatePatunganSplit(amount, "EQUAL");
    return {
      isCoupleShared: true,
      splitMode: "EQUAL",
      payerShareAmount: split.payerShareAmount,
      partnerShareAmount: split.partnerShareAmount,
      counterpartyName,
      splitAdjustmentNote: null,
    };
  }

  let payerShare = parseOptionalShare(rawPayerShare);
  let partnerShare = parseOptionalShare(rawPartnerShare);

  if (payerShare !== null && partnerShare === null && payerShare <= amount) {
    partnerShare = amount - payerShare;
  } else if (
    partnerShare !== null &&
    payerShare === null &&
    partnerShare <= amount
  ) {
    payerShare = amount - partnerShare;
  }

  if (
    payerShare !== null &&
    partnerShare !== null &&
    payerShare + partnerShare === amount
  ) {
    const validated = calculatePatunganSplit(
      amount,
      "CUSTOM",
      payerShare,
      partnerShare
    );
    return {
      isCoupleShared: true,
      splitMode: "CUSTOM",
      payerShareAmount: validated.payerShareAmount,
      partnerShareAmount: validated.partnerShareAmount,
      counterpartyName,
      splitAdjustmentNote: null,
    };
  }

  const fallbackEqual = calculatePatunganSplit(amount, "EQUAL");
  return {
    isCoupleShared: true,
    splitMode: "EQUAL",
    payerShareAmount: fallbackEqual.payerShareAmount,
    partnerShareAmount: fallbackEqual.partnerShareAmount,
    counterpartyName,
    splitAdjustmentNote:
      "Porsi kustom belum cocok dengan total nominal sehingga disesuaikan menjadi Patungan 50/50.",
  };
}

function buildFallbackDescription(params: {
  categoryName: string | null;
  counterpartyName: string | null;
  splitMode: SplitModeValue;
  type: TransactionTypeValue;
}): string {
  const { categoryName, counterpartyName, splitMode, type } = params;
  switch (type) {
    case "INCOME":
      return categoryName ? `Pemasukan ${categoryName}` : "Pemasukan";
    case "TRANSFER":
      return "Transfer antar Dompet";
    case "DEBT":
      return counterpartyName ? `Hutang ke ${counterpartyName}` : "Hutang baru";
    case "RECEIVABLE":
      return counterpartyName
        ? `Piutang dari ${counterpartyName}`
        : "Piutang baru";
    case "EXPENSE":
      if (splitMode === "EACH_PAYS") {
        return counterpartyName
          ? `Bayar masing-masing bersama ${counterpartyName}`
          : "Pengeluaran bayar masing-masing";
      }
      if (splitMode !== "NONE") {
        return counterpartyName
          ? `Patungan bersama ${counterpartyName}`
          : "Pengeluaran Patungan";
      }
      return categoryName ? `Pengeluaran ${categoryName}` : "Pengeluaran";
    default:
      return "Transaksi";
  }
}

function buildDefaultReasoning(draft: {
  categoryName: string | null;
  counterpartyName: string | null;
  splitMode: SplitModeValue;
  type: TransactionTypeValue;
  walletName: string | null;
}): string {
  const walletLabel = draft.walletName
    ? `melalui Dompet ${draft.walletName}`
    : "tanpa Dompet awal";

  if (draft.type === "TRANSFER") {
    return `Terdeteksi sebagai Transfer antar Dompet ${walletLabel}.`;
  }
  if (draft.type === "DEBT") {
    const who = draft.counterpartyName ? ` ke ${draft.counterpartyName}` : "";
    return `Terdeteksi sebagai Hutang${who} (belum mengubah saldo Dompet hingga dilunasi).`;
  }
  if (draft.type === "RECEIVABLE") {
    const who = draft.counterpartyName
      ? ` untuk ${draft.counterpartyName}`
      : "";
    return `Terdeteksi sebagai Piutang${who} ${walletLabel}.`;
  }
  if (draft.type === "INCOME") {
    const cat = draft.categoryName ? ` Kategori ${draft.categoryName}` : "";
    return `Terdeteksi sebagai Pemasukan${cat} ${walletLabel}.`;
  }
  if (draft.splitMode === "EACH_PAYS") {
    return `Pengeluaran bayar masing-masing ${walletLabel}, memotong dompet kamu dan pasangan tanpa hutang.`;
  }
  if (draft.splitMode !== "NONE") {
    const modeLabel =
      draft.splitMode === "EQUAL" ? "Patungan 50/50" : "Patungan porsi kustom";
    return `Terdeteksi sebagai Pengeluaran ${modeLabel} ${walletLabel}.`;
  }
  const cat = draft.categoryName ? ` Kategori ${draft.categoryName}` : "";
  return `Terdeteksi sebagai Pengeluaran${cat} ${walletLabel}.`;
}

function resolveWalletsForDraft(params: {
  raw: RawVoiceDraft;
  type: TransactionTypeValue;
  wallets: readonly VoiceWalletContext[];
}): {
  sourceWallet: VoiceWalletContext | null;
  targetWallet: VoiceWalletContext | null;
} {
  const { raw, type, wallets } = params;
  if (type === "DEBT") {
    return { sourceWallet: null, targetWallet: null };
  }

  const matchedSource = matchWalletByIdOrName(
    wallets,
    raw.walletId,
    raw.walletName
  );
  const sourceWallet = matchedSource ?? getDefaultWallet(wallets);

  if (type !== "TRANSFER") {
    return { sourceWallet, targetWallet: null };
  }

  let targetWallet = matchWalletByIdOrName(
    wallets,
    raw.targetWalletId,
    raw.targetWalletName,
    sourceWallet?.id
  );
  if (!targetWallet && sourceWallet) {
    targetWallet = wallets.find((w) => w.id !== sourceWallet.id) ?? null;
  }

  return { sourceWallet, targetWallet };
}

function resolvePartnerWalletForDraft(params: {
  partner?: VoicePartnerContext | null;
  raw: RawVoiceDraft;
  splitMode: SplitModeValue;
}): { id: string | null; name: string | null } {
  const { partner, raw, splitMode } = params;
  if (splitMode !== "EACH_PAYS" || !partner) {
    return { id: null, name: null };
  }

  const partnerWallets = partner.partnerWallets ?? [];
  const matched = matchWalletByIdOrName(
    partnerWallets,
    raw.partnerWalletId,
    raw.partnerWalletName
  );
  if (matched) {
    return { id: matched.id, name: matched.name };
  }

  if (partner.defaultPartnerWalletId) {
    const defaultFromList = partnerWallets.find(
      (w) => w.id === partner.defaultPartnerWalletId
    );
    return {
      id: partner.defaultPartnerWalletId,
      name: defaultFromList?.name ?? partner.defaultPartnerWalletName ?? null,
    };
  }

  const [firstPartnerWallet] = partnerWallets;
  if (firstPartnerWallet) {
    return { id: firstPartnerWallet.id, name: firstPartnerWallet.name };
  }

  return { id: null, name: null };
}

function normalizeSingleDraft(
  raw: RawVoiceDraft,
  index: number,
  context: VoiceCategorizationContext,
  referenceDate: string
): VoiceDraftTransaction | null {
  const amount = parseIndonesianAmount(raw.amount);
  if (amount === null || amount <= 0) {
    return null;
  }

  const type = normalizeDraftType(raw.type);
  const date = normalizeDraftDate(raw.date, referenceDate);
  const rawDescription = raw.description?.trim().slice(0, 160) ?? "";
  const rawCounterparty = raw.counterpartyName?.trim().slice(0, 80) || null;

  const { sourceWallet, targetWallet } = resolveWalletsForDraft({
    raw,
    type,
    wallets: context.wallets,
  });

  const matchedCategory = matchCategory({
    categories: context.categories,
    categoryId: raw.categoryId,
    categoryName: raw.categoryName,
    description: rawDescription,
    type,
  });

  const walletIsShared = sourceWallet?.type === "SHARED";
  const splitInfo = resolveDraftSplit({
    amount,
    type,
    isCoupleShared: Boolean(raw.isCoupleShared) || walletIsShared,
    rawSplitMode: normalizeSplitMode(raw.splitMode),
    rawPayerShare: raw.payerShareAmount,
    rawPartnerShare: raw.partnerShareAmount,
    rawCounterpartyName: rawCounterparty,
    partnerName: context.partner?.partnerName ?? null,
  });

  const resolvedPartnerWallet = resolvePartnerWalletForDraft({
    raw,
    splitMode: splitInfo.splitMode,
    partner: context.partner,
  });

  const description =
    rawDescription ||
    buildFallbackDescription({
      type,
      categoryName: matchedCategory?.name ?? null,
      counterpartyName: splitInfo.counterpartyName,
      splitMode: splitInfo.splitMode,
    });

  const baseReasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      buildDefaultReasoning({
        type,
        walletName: sourceWallet?.name ?? null,
        categoryName: matchedCategory?.name ?? null,
        counterpartyName: splitInfo.counterpartyName,
        splitMode: splitInfo.splitMode,
      })
  );

  const reasoning = splitInfo.splitAdjustmentNote
    ? `${baseReasoning} ${splitInfo.splitAdjustmentNote}`
    : baseReasoning;

  const tempId =
    raw.tempId?.trim() ||
    `draft-${index + 1}-${crypto.randomUUID().slice(0, 8)}`;

  return {
    tempId,
    type,
    amount,
    description,
    date,
    walletId: sourceWallet?.id ?? null,
    walletName: sourceWallet?.name ?? null,
    targetWalletId: targetWallet?.id ?? null,
    partnerWalletId: resolvedPartnerWallet.id,
    partnerWalletName: resolvedPartnerWallet.name,
    categoryId: matchedCategory?.id ?? null,
    categoryName: matchedCategory?.name ?? null,
    isCoupleShared: splitInfo.isCoupleShared,
    splitMode: splitInfo.splitMode,
    payerShareAmount: splitInfo.payerShareAmount,
    partnerShareAmount: splitInfo.partnerShareAmount,
    counterpartyName: splitInfo.counterpartyName,
    confidence: clampConfidence(raw.confidence, 0.85),
    reasoning,
  };
}

/**
 * Strictly validates and normalizes raw AI or fallback drafts against the user's
 * real Dompet, Kategori, date, and ADR 0005 Patungan split invariants.
 */
export function normalizeVoiceDrafts(
  rawDrafts: readonly RawVoiceDraft[],
  context: VoiceCategorizationContext
): VoiceDraftTransaction[] {
  const referenceDate = resolveReferenceDate(context.clientDate);
  const normalized: VoiceDraftTransaction[] = [];

  for (const raw of rawDrafts) {
    const draft = normalizeSingleDraft(
      raw,
      normalized.length,
      context,
      referenceDate
    );
    if (draft) {
      normalized.push(draft);
    }
  }

  return normalized;
}

// ============================================================================
// Deterministic Indonesian Rule-Based Fallback Parser
// ============================================================================

const COUNTERPARTY_STOPWORDS = new Set([
  "aku",
  "saya",
  "gue",
  "gua",
  "gw",
  "tadi",
  "terus",
  "trus",
  "lalu",
  "sama",
  "dan",
  "juga",
  "uang",
  "duit",
  "pakai",
  "pake",
  "buat",
  "untuk",
  "dari",
  "ke",
  "di",
  "yang",
  "ini",
  "itu",
  "sebesar",
  "nominal",
  "kemarin",
  "barusan",
  "hari",
  "rupiah",
  "rp",
  "patungan",
  "split",
  "beli",
  "bayar",
  "tunai",
  "cash",
  "dompet",
  "bank",
]);

function stripSplitPatternsForAmountScan(clause: string): string {
  return clause
    .replace(EQUAL_SPLIT_REGEX, " ")
    .replace(PERCENT_SPLIT_REGEX, " ")
    .replace(RATIO_SPLIT_REGEX, " ")
    .replace(CUSTOM_NAMED_SPLIT_REGEX, " ");
}

function splitTranscriptIntoClauses(transcript: string): string[] {
  const rawParts = transcript
    .trim()
    .split(CLAUSE_SPLIT_REGEX)
    .map((part) => part.trim())
    .filter(Boolean);

  if (rawParts.length <= 1) {
    return rawParts;
  }

  const merged: string[] = [];
  for (const part of rawParts) {
    const previous = merged.at(-1);
    if (previous === undefined) {
      merged.push(part);
      continue;
    }

    const partHasAmount =
      extractAmountFromClause(stripSplitPatternsForAmountScan(part)) !== null;
    const prevHasAmount =
      extractAmountFromClause(stripSplitPatternsForAmountScan(previous)) !==
      null;

    if (partHasAmount && prevHasAmount) {
      merged.push(part);
    } else {
      merged[merged.length - 1] = `${previous} ${part}`;
    }
  }

  return merged;
}

function resolveDateFromClause(clause: string, referenceDate: string): string {
  if (KEMARIN_LUSA_REGEX.test(clause)) {
    return shiftIsoDate(referenceDate, -2);
  }
  const daysAgoMatch = DAYS_AGO_REGEX.exec(clause);
  if (daysAgoMatch?.groups?.count) {
    const rawCount = daysAgoMatch.groups.count.toLowerCase();
    const days =
      rawCount in INDONESIAN_NUMBER_WORDS
        ? INDONESIAN_NUMBER_WORDS[rawCount]
        : Number(rawCount);
    if (Number.isSafeInteger(days) && days > 0 && days <= 30) {
      return shiftIsoDate(referenceDate, -days);
    }
  }
  if (KEMARIN_REGEX.test(clause)) {
    return shiftIsoDate(referenceDate, -1);
  }
  return referenceDate;
}

function capitalizeWord(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function isWalletNameCandidate(
  candidate: string,
  wallets: readonly VoiceWalletContext[]
): boolean {
  const norm = normalizeKey(candidate);
  return wallets.some((w) => normalizeKey(w.name) === norm);
}

function extractCounterpartyName(
  clause: string,
  partnerName: string | null,
  wallets: readonly VoiceWalletContext[]
): string | null {
  const paylaterMatch = PAYLATER_KEYWORD_REGEX.exec(clause);
  if (paylaterMatch?.groups?.provider) {
    return capitalizeWord(paylaterMatch.groups.provider.toLowerCase());
  }

  const otherBorrow = OTHER_BORROW_REGEX.exec(clause);
  const otherName = otherBorrow?.groups?.name?.trim();
  if (
    otherName &&
    !COUNTERPARTY_STOPWORDS.has(otherName.toLowerCase()) &&
    !isWalletNameCandidate(otherName, wallets)
  ) {
    return capitalizeWord(otherName);
  }

  const afterVerb = COUNTERPARTY_AFTER_VERB_REGEX.exec(clause);
  const afterName = afterVerb?.groups?.name?.trim();
  if (
    afterName &&
    !COUNTERPARTY_STOPWORDS.has(afterName.toLowerCase()) &&
    !isWalletNameCandidate(afterName, wallets)
  ) {
    return capitalizeWord(afterName);
  }

  COUNTERPARTY_PREPOSITION_REGEX.lastIndex = 0;
  let prepMatch = COUNTERPARTY_PREPOSITION_REGEX.exec(clause);
  while (prepMatch !== null) {
    const prepName = prepMatch.groups?.name?.trim();
    if (
      prepName &&
      !COUNTERPARTY_STOPWORDS.has(prepName.toLowerCase()) &&
      !isWalletNameCandidate(prepName, wallets)
    ) {
      return capitalizeWord(prepName);
    }
    prepMatch = COUNTERPARTY_PREPOSITION_REGEX.exec(clause);
  }

  if (COUPLE_KEYWORD_REGEX.test(clause)) {
    return partnerName ?? "Pasangan";
  }

  return null;
}

function detectTransferWallets(
  clause: string,
  wallets: readonly VoiceWalletContext[]
): {
  isTransfer: boolean;
  sourceWallet: VoiceWalletContext | null;
  targetWallet: VoiceWalletContext | null;
} {
  if (!TRANSFER_KEYWORD_REGEX.test(clause)) {
    return { isTransfer: false, sourceWallet: null, targetWallet: null };
  }

  const cashWallet =
    wallets.find(
      (w) => normalizeKey(w.name) === "tunai" || w.type === "CASH"
    ) ?? null;
  const dariTarget = DARI_PHRASE_REGEX.exec(clause)?.groups?.target;
  const keTarget = KE_PHRASE_REGEX.exec(clause)?.groups?.target;
  const dariWallet = dariTarget
    ? matchWalletByIdOrName(wallets, null, dariTarget)
    : null;
  const keWallet = keTarget
    ? matchWalletByIdOrName(wallets, null, keTarget, dariWallet?.id)
    : null;

  if (TARIK_TUNAI_REGEX.test(clause)) {
    const src =
      dariWallet ??
      findWalletMentionedInText(clause, wallets, cashWallet?.id) ??
      wallets.find((w) => w.id !== cashWallet?.id) ??
      null;
    return { isTransfer: true, sourceWallet: src, targetWallet: cashWallet };
  }

  if (SETOR_TUNAI_REGEX.test(clause)) {
    const dst =
      keWallet ??
      findWalletMentionedInText(clause, wallets, cashWallet?.id) ??
      wallets.find((w) => w.id !== cashWallet?.id) ??
      null;
    return { isTransfer: true, sourceWallet: cashWallet, targetWallet: dst };
  }

  if (TOPUP_KEYWORD_REGEX.test(clause)) {
    const topupTarget = TOPUP_TARGET_REGEX.exec(clause)?.groups?.target;
    const dst =
      (topupTarget
        ? matchWalletByIdOrName(wallets, null, topupTarget)
        : null) ?? keWallet;
    const src =
      dariWallet ??
      findWalletMentionedInText(clause, wallets, dst?.id) ??
      wallets.find((w) => w.id !== dst?.id) ??
      null;
    return { isTransfer: true, sourceWallet: src, targetWallet: dst };
  }

  const matchedSrc = dariWallet ?? findWalletMentionedInText(clause, wallets);
  const matchedDst =
    keWallet ??
    (matchedSrc
      ? findWalletMentionedInText(clause, wallets, matchedSrc.id)
      : null);

  if (matchedDst && matchedSrc && matchedDst.id !== matchedSrc.id) {
    return {
      isTransfer: true,
      sourceWallet: matchedSrc,
      targetWallet: matchedDst,
    };
  }

  if (dariWallet || keWallet) {
    return {
      isTransfer: true,
      sourceWallet: matchedSrc,
      targetWallet: matchedDst,
    };
  }

  return { isTransfer: false, sourceWallet: null, targetWallet: null };
}

function detectSplitIntent(
  clause: string,
  amount: number
): {
  isCoupleShared: boolean;
  partnerShareAmount: number | null;
  payerShareAmount: number | null;
  splitMode: SplitModeValue;
} {
  const hasPatunganKeyword = PATUNGAN_KEYWORD_REGEX.test(clause);
  const hasCoupleKeyword = COUPLE_KEYWORD_REGEX.test(clause);

  const namedCustom = CUSTOM_NAMED_SPLIT_REGEX.exec(clause);
  if (namedCustom?.groups?.payer && namedCustom.groups.partner) {
    const payer = parseIndonesianAmount(namedCustom.groups.payer);
    const partner = parseIndonesianAmount(namedCustom.groups.partner);
    if (payer !== null && partner !== null && payer + partner === amount) {
      return {
        isCoupleShared: true,
        splitMode: "CUSTOM",
        payerShareAmount: payer,
        partnerShareAmount: partner,
      };
    }
  }

  const ratioMatch =
    PERCENT_SPLIT_REGEX.exec(clause) ?? RATIO_SPLIT_REGEX.exec(clause);
  if (ratioMatch?.groups?.left && ratioMatch.groups.right) {
    const left = Number(ratioMatch.groups.left);
    const right = Number(ratioMatch.groups.right);
    if (left + right === 100 && left > 0 && right > 0) {
      if (left === 50 && right === 50) {
        const eq = calculatePatunganSplit(amount, "EQUAL");
        return {
          isCoupleShared: true,
          splitMode: "EQUAL",
          payerShareAmount: eq.payerShareAmount,
          partnerShareAmount: eq.partnerShareAmount,
        };
      }
      const partnerShare = Math.round((amount * right) / 100);
      const payerShare = amount - partnerShare;
      return {
        isCoupleShared: true,
        splitMode: "CUSTOM",
        payerShareAmount: payerShare,
        partnerShareAmount: partnerShare,
      };
    }
  }

  if (hasPatunganKeyword) {
    const eq = calculatePatunganSplit(amount, "EQUAL");
    return {
      isCoupleShared: true,
      splitMode: "EQUAL",
      payerShareAmount: eq.payerShareAmount,
      partnerShareAmount: eq.partnerShareAmount,
    };
  }

  return {
    isCoupleShared: hasCoupleKeyword,
    splitMode: "NONE",
    payerShareAmount: null,
    partnerShareAmount: null,
  };
}

function classifyFallbackType(
  clause: string,
  hasSplit: boolean,
  isTransfer: boolean
): TransactionTypeValue {
  if (isTransfer) {
    return "TRANSFER";
  }
  if (hasSplit) {
    return "EXPENSE";
  }
  if (PAYLATER_KEYWORD_REGEX.test(clause) || PASSIVE_DEBT_REGEX.test(clause)) {
    return "DEBT";
  }
  if (LEND_VERB_REGEX.test(clause)) {
    return "RECEIVABLE";
  }
  if (BORROW_VERB_REGEX.test(clause)) {
    if (SELF_BORROW_REGEX.test(clause)) {
      return "DEBT";
    }
    const otherName = OTHER_BORROW_REGEX.exec(clause)?.groups?.name;
    if (otherName && !COUNTERPARTY_STOPWORDS.has(otherName.toLowerCase())) {
      return "RECEIVABLE";
    }
    return "DEBT";
  }
  if (INCOME_KEYWORD_REGEX.test(clause)) {
    return "INCOME";
  }
  return "EXPENSE";
}

function cleanClauseDescription(clause: string): string {
  let desc = clause.trim();
  while (STRIP_LEADING_CONNECTORS_REGEX.test(desc)) {
    desc = desc.replace(STRIP_LEADING_CONNECTORS_REGEX, "").trim();
  }
  if (!desc) {
    return "Transaksi";
  }
  return capitalizeWord(desc);
}

function detectEachPaysInClause(clause: string): {
  amount: number;
  partnerShareAmount: number;
  payerShareAmount: number;
} | null {
  const hasEachPaysKeyword = EACH_PAYS_KEYWORD_REGEX.test(clause);
  const perPersonMatch =
    EACH_PAYS_PER_PERSON_AFTER_REGEX.exec(clause) ??
    EACH_PAYS_PER_PERSON_BEFORE_REGEX.exec(clause);

  if (!(hasEachPaysKeyword || perPersonMatch)) {
    return null;
  }

  const namedCustom = CUSTOM_NAMED_SPLIT_REGEX.exec(clause);
  if (namedCustom?.groups?.payer && namedCustom.groups.partner) {
    const payer = parseIndonesianAmount(namedCustom.groups.payer);
    const partner = parseIndonesianAmount(namedCustom.groups.partner);
    if (payer !== null && partner !== null) {
      return {
        amount: payer + partner,
        payerShareAmount: payer,
        partnerShareAmount: partner,
      };
    }
  }

  if (perPersonMatch?.groups?.eachAmount) {
    const eachVal = parseIndonesianAmount(perPersonMatch.groups.eachAmount);
    if (eachVal !== null && eachVal > 0) {
      const withoutPerPerson = clause.replace(perPersonMatch[0], " ");
      const separateTotal = extractAmountFromClause(
        stripSplitPatternsForAmountScan(withoutPerPerson)
      );
      const total =
        separateTotal !== null && separateTotal === eachVal * 2
          ? separateTotal
          : eachVal * 2;
      return {
        amount: total,
        payerShareAmount: eachVal,
        partnerShareAmount: total - eachVal,
      };
    }
  }

  const totalAmount = extractAmountFromClause(
    stripSplitPatternsForAmountScan(clause)
  );
  if (totalAmount === null || totalAmount <= 0) {
    return null;
  }
  const split = calculatePatunganSplit(totalAmount, "EACH_PAYS");
  return {
    amount: totalAmount,
    payerShareAmount: split.payerShareAmount,
    partnerShareAmount: split.partnerShareAmount,
  };
}

function resolveFallbackPartnerMeta(params: {
  clause: string;
  context: VoiceCategorizationContext;
  splitMode: SplitModeValue;
  type: TransactionTypeValue;
}): {
  counterpartyName: string | null;
  partnerWalletId: string | null;
  partnerWalletName: string | null;
} {
  const { clause, context, splitMode, type } = params;
  const needsCounterparty =
    type === "DEBT" || type === "RECEIVABLE" || splitMode !== "NONE";
  let counterpartyName: string | null = null;

  if (needsCounterparty) {
    counterpartyName = extractCounterpartyName(
      clause,
      context.partner?.partnerName ?? null,
      context.wallets
    );
    if (!counterpartyName && splitMode === "EACH_PAYS") {
      counterpartyName = context.partner?.partnerName ?? "Pasangan";
    }
  }

  if (splitMode !== "EACH_PAYS") {
    return {
      counterpartyName,
      partnerWalletId: null,
      partnerWalletName: null,
    };
  }

  const [firstWallet] = context.partner?.partnerWallets ?? [];
  return {
    counterpartyName,
    partnerWalletId:
      context.partner?.defaultPartnerWalletId ?? firstWallet?.id ?? null,
    partnerWalletName:
      context.partner?.defaultPartnerWalletName ?? firstWallet?.name ?? null,
  };
}

function buildFallbackRawDraftFromClause(
  clause: string,
  context: VoiceCategorizationContext,
  referenceDate: string
): RawVoiceDraft | null {
  const eachPays = detectEachPaysInClause(clause);
  const amount =
    eachPays?.amount ??
    extractAmountFromClause(stripSplitPatternsForAmountScan(clause));
  if (amount === null || amount <= 0) {
    return null;
  }

  const transfer = eachPays
    ? { isTransfer: false, sourceWallet: null, targetWallet: null }
    : detectTransferWallets(clause, context.wallets);
  const split = eachPays
    ? {
        isCoupleShared: true,
        splitMode: "EACH_PAYS" as const,
        payerShareAmount: eachPays.payerShareAmount,
        partnerShareAmount: eachPays.partnerShareAmount,
      }
    : detectSplitIntent(clause, amount);
  const type = classifyFallbackType(
    clause,
    split.splitMode !== "NONE",
    transfer.isTransfer
  );
  const date = resolveDateFromClause(clause, referenceDate);
  const mentionedWallet = transfer.isTransfer
    ? transfer.sourceWallet
    : findWalletMentionedInText(clause, context.wallets);
  const partnerMeta = resolveFallbackPartnerMeta({
    clause,
    context,
    splitMode: split.splitMode,
    type,
  });

  return {
    type,
    amount,
    description: cleanClauseDescription(clause),
    date,
    walletId: mentionedWallet?.id ?? null,
    walletName: mentionedWallet?.name ?? null,
    targetWalletId: transfer.isTransfer
      ? (transfer.targetWallet?.id ?? null)
      : null,
    targetWalletName: transfer.isTransfer
      ? (transfer.targetWallet?.name ?? null)
      : null,
    partnerWalletId: partnerMeta.partnerWalletId,
    partnerWalletName: partnerMeta.partnerWalletName,
    categoryId: null,
    categoryName: null,
    isCoupleShared: split.isCoupleShared,
    splitMode: split.splitMode,
    payerShareAmount: split.payerShareAmount,
    partnerShareAmount: split.partnerShareAmount,
    counterpartyName: partnerMeta.counterpartyName,
    confidence: 0.78,
    reasoning:
      split.splitMode === "EACH_PAYS"
        ? "Pengeluaran berdua bayar masing-masing, langsung memotong dompet kamu dan pasangan tanpa hutang."
        : "Catatan disiapkan otomatis dari teks kamu. Periksa nominal dan dompet sebelum disimpan.",
  };
}

/**
 * Deterministic Indonesian rule-based fallback parser used when Gemini
 * is unavailable, rate-limited, or unconfigured during offline testing.
 */
export function parseTranscriptFallback(
  transcript: string,
  context: VoiceCategorizationContext
): { drafts: VoiceDraftTransaction[]; summary: string } {
  const trimmed = transcript.trim();
  if (!trimmed) {
    return {
      drafts: [],
      summary: "Catatan masih kosong. Ucapkan atau ketik transaksi kamu dulu.",
    };
  }

  const referenceDate = resolveReferenceDate(context.clientDate);
  const clauses = splitTranscriptIntoClauses(trimmed);
  const rawDrafts: RawVoiceDraft[] = [];

  for (const clause of clauses) {
    const rawDraft = buildFallbackRawDraftFromClause(
      clause,
      context,
      referenceDate
    );
    if (rawDraft) {
      rawDrafts.push(rawDraft);
    }
  }

  const drafts = normalizeVoiceDrafts(rawDrafts, context);
  const summary =
    drafts.length > 0
      ? `Berhasil menyiapkan ${drafts.length} catatan transaksi. Cek detailnya dulu sebelum disimpan, ya.`
      : "Belum ada nominal transaksi yang terbaca dari catatan ini. Coba sebutkan nominalnya, misalnya 25rb.";

  return { drafts, summary };
}

// ============================================================================
// Stage 2: Live Google AI Studio (Gemini Flash) Categorization
// ============================================================================

interface RawGeminiPayload {
  drafts?: RawVoiceDraft[];
  summary?: string;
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
    const summary =
      typeof record.summary === "string" ? record.summary.trim() : undefined;
    return { drafts, summary };
  } catch {
    return null;
  }
}

async function requestGeminiStructuredDrafts(params: {
  ai: GoogleGenAI;
  context: VoiceCategorizationContext;
  model: string;
  prompt: { systemInstruction: string; userPrompt: string };
  startTime: number;
  transcript: string;
}): Promise<VoiceCategorizeResult | null> {
  const { ai, context, model, prompt, startTime, transcript } = params;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt.userPrompt,
      config: {
        systemInstruction: prompt.systemInstruction,
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: GEMINI_RESPONSE_SCHEMA,
      },
    });

    const payload = parseGeminiJsonPayload(response.text ?? "");
    if (!payload) {
      return null;
    }

    const drafts = normalizeVoiceDrafts(payload.drafts ?? [], context);
    const defaultSummary =
      drafts.length > 0
        ? `Berhasil menyiapkan ${drafts.length} catatan transaksi. Cek detailnya dulu sebelum disimpan, ya.`
        : "Belum ada transaksi keuangan yang terbaca dari catatan ini.";
    const summary = payload.summary
      ? sanitizeFriendlyCopy(payload.summary)
      : defaultSummary;

    return {
      transcript,
      summary,
      model,
      latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
      drafts,
    };
  } catch {
    return null;
  }
}

/**
 * Categorizes an Indonesian transcript into structured Draft Transaksi AI items
 * using Google AI Studio Gemini Flash (`gemini-2.5-flash` with fallback to
 * `gemini-2.0-flash`), falling back to the deterministic local parser only when
 * the API key is missing or Gemini requests fail.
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
  const apiKey = params.apiKey?.trim() ?? "";

  if (apiKey) {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = buildVoiceCategorizationPrompt(transcript, params.context);

    const primaryResult = await requestGeminiStructuredDrafts({
      ai,
      model: PRIMARY_GEMINI_MODEL,
      prompt,
      context: params.context,
      transcript,
      startTime,
    });
    if (primaryResult) {
      return primaryResult;
    }

    const fallbackModelResult = await requestGeminiStructuredDrafts({
      ai,
      model: FALLBACK_GEMINI_MODEL,
      prompt,
      context: params.context,
      transcript,
      startTime,
    });
    if (fallbackModelResult) {
      return fallbackModelResult;
    }
  }

  const fallback = parseTranscriptFallback(transcript, params.context);
  return {
    transcript,
    summary: fallback.summary,
    model: LOCAL_FALLBACK_MODEL,
    latencyMs: Math.max(0, Math.round(performance.now() - startTime)),
    drafts: fallback.drafts,
  };
}
