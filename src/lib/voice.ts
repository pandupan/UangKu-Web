import type { Schema } from "@google/genai";
import { GoogleGenAI, Type } from "@google/genai";
import type { SplitModeValue, TransactionTypeValue } from "./accounting";
import { calculatePatunganSplit } from "./accounting";

// ============================================================================
// Constants & Model Identifiers
// ============================================================================

export const MAX_AUDIO_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_RECEIPT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_TRANSCRIPT_LENGTH = 2000;

export const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const ALLOWED_RECEIPT_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
]);

const RECEIPT_EXTENSION_TO_MIME: Readonly<Record<string, string>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

export const PRIMARY_WHISPER_MODEL =
  "@cf/openai/whisper-large-v3-turbo" as const;
export const FALLBACK_WHISPER_MODEL = "@cf/openai/whisper" as const;
/**
 * Free-tier Gemini model fallback chain ordered from highest verified
 * capability to fastest high-quota fallback. Only models that passed live
 * Indonesian dialect/setup + receipt OCR checks on `v1beta` are included.
 * (`gemini-3.8-flash` and `gemini-3.6-flash` stayed `503`/timeout in live
 * probes on 2026-12-28 and can be prepended once stable.)
 */
export const GEMINI_MODEL_CHAIN = [
  "gemini-3-flash-preview",
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite",
] as const;
export const [PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL] = GEMINI_MODEL_CHAIN;
export const GEMINI_MODEL_TIMEOUT_MS = 10_000;
export const GEMINI_RECEIPT_MODEL_TIMEOUT_MS = 11_000;
export const GEMINI_TOTAL_TIMEOUT_MS = 25_000;
export const GEMINI_MIN_ATTEMPT_BUDGET_MS = 1500;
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
  /(?:(?<count>\d+(?:[.,]\d+)?|satu|se|sa|sak|dua|rong|tiga|tilu|telu|telung|empat|opat|papat|patang|lima|limang|enam|genep|tujuh|pitung|delapan|wolung|sembilan|sangang|sepuluh)\s+)?(?<slang>ceban|capceng|goceng|gopek|gope|seceng|ceceng|goban|noban|cepek|cepe|gocap|jigo|pekgo|selawe|slawi|seket|sewidak|suwidak)(?:\s+(?<unit>ribu|rebu|rebi|rewu|ewu|rb))?\b/iu;
const SETENGAH_JUTA_REGEX =
  /(?:(?<whole>satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|\d+)\s+)?(?:setengah|stengah)\s+(?<unit>juta|juto|yuto|yuta|jt|ribu|rebu|rewu|ewu|rb)\b/iu;
const FORMATTED_IDR_REGEX =
  /(?:rp\.?\s*)(?<amount>\d{1,3}(?:[.,]\d{3})+|\d+)(?:,-)?/giu;
const PLAIN_THOUSAND_REGEX = /\b(?<amount>\d{1,3}(?:\.\d{3})+)\b/gu;
const LARGE_INTEGER_REGEX = /\b(?<amount>\d{3,})\b/gu;
const WORD_AMOUNT_REGEX =
  /\b(?<words>(?:se(?:ratus|ribu|wu|juta|puluh|belas)|sa(?:rebu|juta)|sak\s+yut[oa]|satu|dua|rong|tiga|tilu|telu|telung|empat|opat|papat|patang|lima|limang|limolas|rolas|telulas|patbelas|sewelas|enam|genep|tujuh|pitung|delapan|wolung|sembilan|sangang|sepuluh|sebelas|selawe|slawi|seket|sewidak|suwidak)(?:\s+(?:belas|welas|puluh|puluah|pulo|ratus|ratuih|ribu|rebu|rebi|rewu|ewu|juta|juto|yuto|yuta|satu|dua|rong|tiga|tilu|telu|telung|empat|opat|papat|patang|lima|limang|enam|genep|tujuh|pitung|delapan|wolung|sembilan|sangang|se(?:ratus|ribu|wu|juta|puluh|belas)))*)\b/giu;

const EQUAL_SPLIT_REGEX =
  /\b(?:50\s*[/-]\s*50|50\s+50|fifty\s+fifty|bagi\s+(?:dua|2|rata)|patungan\s+rata)\b/iu;
const PATUNGAN_KEYWORD_REGEX =
  /\b(?:patungan|patung|urunan|iuran|split(?:\s+bill)?|bagi\s+(?:dua|2|rata)|50\s*[/-]\s*50|50\s+50)\b/iu;
const EACH_PAYS_KEYWORD_REGEX =
  /\b(?:masing[\s-]*masing|bayar\s+sendiri[\s-]*sendiri|sendiri[\s-]*sendiri|d?hewe[\s-]*d?hewe|dewe[\s-]*dewe|sorangan[\s-]*sorangan|potong\s+dompet\s+berdua|potong\s+berdua|dompet\s+masing[\s-]*masing)\b/iu;
const EACH_PAYS_PER_PERSON_AFTER_REGEX =
  /\b(?:masing[\s-]*masing|d?hewe[\s-]*d?hewe|dewe[\s-]*dewe|sorangan[\s-]*sorangan|per\s+orang|tiap\s+orang)\s+(?:bayar\s+|keluar\s+)?(?<eachAmount>(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rebu|ewu|rb|k)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|(?:ceban|goceng|goban|gocap|noban|jigo|selawe|seket|lima\s+puluh\s+ribu|seket\s+ewu)\b)/iu;
const EACH_PAYS_PER_PERSON_BEFORE_REGEX =
  /(?<eachAmount>(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rebu|ewu|rb|k)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|(?:ceban|goceng|goban|gocap|noban|jigo|selawe|seket|lima\s+puluh\s+ribu|seket\s+ewu)\b)\s+(?:masing[\s-]*masing|d?hewe[\s-]*d?hewe|dewe[\s-]*dewe|sorangan[\s-]*sorangan)\b/iu;
const EM_DASH_REGEX = /\s*[—–]\s*/gu;
const COUPLE_KEYWORD_REGEX =
  /\b(?:pasangan|pacar|istri|suami|berdua|bareng pasangan|jeung pasangan|karo pasangan|ruang pasangan|dompet bersama)\b/iu;
const PERCENT_SPLIT_REGEX =
  /(?<left>\d{1,2})\s*%?\s*(?:[/-]|\s+)\s*(?<right>\d{1,2})\s*%/iu;
const RATIO_SPLIT_REGEX =
  /(?:patungan|split)\s+(?<left>\d{1,2})\s*[/-]\s*(?<right>\d{1,2})\b/iu;
const CUSTOM_NAMED_SPLIT_REGEX =
  /(?:aku|saya|gue|gua|gw)\s+(?<payer>\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)?|\d{1,3}(?:\.\d{3})+)\s*(?:,|dan|sama)?\s*(?:dia|pasangan|pacar|istri|suami|[a-z]+)\s+(?<partner>\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)?|\d{1,3}(?:\.\d{3})+)/iu;

const DAYS_AGO_REGEX =
  /\b(?<count>\d+|dua|tiga|empat|lima)\s+hari\s+(?:lalu|yang\s+lalu)\b/iu;
const KEMARIN_LUSA_REGEX =
  /\b(?:kemarin\s+lusa|dhewingi|dewingi|winginane|mangkukna)\b/iu;
const KEMARIN_REGEX = /\b(?:kemarin|semalem|semalam|wingi|kamari)\b/iu;

const TRANSFER_KEYWORD_REGEX =
  /\b(?:transfer|tf|pindah\s+saldo|pindahin|top\s*up|topup|isi\s+saldo|tarik\s+tunai|ambil\s+tunai|cash\s*out|pull\s*cash|setor\s+tunai)\b/iu;
const TOPUP_KEYWORD_REGEX = /\b(?:top\s*up|topup|isi\s+saldo)\b/iu;
const TARIK_TUNAI_REGEX =
  /\b(?:tarik|ambil)\s+tunai\b|\b(?:cash\s*out|pull\s*cash)\b/iu;
const SETOR_TUNAI_REGEX = /\bsetor\s+tunai\b/iu;
const DARI_PHRASE_REGEX =
  /\bdari\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:ke|buat|untuk|sebesar|nominal|\d)|$)/iu;
const KE_PHRASE_REGEX =
  /\bke\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|buat|untuk|sebesar|nominal|\d)|$)/iu;
const TOPUP_TARGET_REGEX =
  /\b(?:top\s*up|topup|isi\s+saldo)\s+(?<target>[a-z0-9\s]+?)(?:\s+(?:dari|sebesar|pakai|pake|nggo|make|\d)|$)/iu;

const INCOME_KEYWORD_REGEX =
  /\b(?:gaji|gajian|bonus|thr|hadiah|pemasukan|dapat\s+uang|dapet\s+uang|oleh\s+duit|terima\s+uang|dikasih|dikasi|refund|cashback|reimburse|komisi|freelance|insentif|dividen|honor|omzet|laku)\b/iu;
const PAYLATER_KEYWORD_REGEX =
  /\b(?<provider>paylater|spaylater|gopaylater|kredivo|akulaku|kasbon)\b/iu;
const PASSIVE_DEBT_REGEX = /\b(?:ditalangin|dibayarin)\b/iu;
const LEND_VERB_REGEX =
  /\b(?:piutang|minjemin|pinjemin|meminjamkan|pinjamkan|ngutangi|nyilihi|nambutkeun|dipinjem|dipinjam|nalangin|talangin|menalangi)\b/iu;
const BORROW_VERB_REGEX =
  /\b(?:pinjem|pinjam|ngutang|hutang|utang|nyelang|nyilih|nganjuk|nyambut|nambu)\b/iu;
const SELF_BORROW_REGEX =
  /\b(?:aku|saya|gue|gua|gw|ane|aye|kulo|abdi)\s+(?:pinjem|pinjam|ngutang|hutang|utang|nyelang|nyilih|nganjuk|nyambut|nambu)\b/iu;
const OTHER_BORROW_REGEX =
  /\b(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\s+(?:pinjem|pinjam|ngutang|hutang|utang|nyelang|nyilih|nganjuk|nyambut|kasbon)\b/u;
const COUNTERPARTY_AFTER_VERB_REGEX =
  /\b(?:piutang|hutang|utang|ngutang|ngutangi|nyilihi|nambutkeun|nyelang|nyilih|nganjuk|nyambut|pinjem|pinjam|minjemin|pinjemin|meminjamkan|nalangin|talangin|menalangi|ditalangin|dibayarin)\s+(?:(?:ke|sama|dari|buat|untuk|uang|duit|dhuwit|artos)\s+)*(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\b/iu;
const COUNTERPARTY_PREPOSITION_REGEX =
  /\b(?:dari|ke|sama)\s+(?<name>[A-Za-z][A-Za-z0-9'.-]{1,24})\b/giu;

const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/u;
const SETUP_ACTION_PREFIX_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan|buka)\s+(?:juga\s+)?(?:dompet|e-?\s*wallet|rekening|akun(?:\s+(?:saham|investasi|sekuritas))?|tabungan|kategori(?:\s+(?:pengeluaran|pemasukan))?)\b/iu;
const SETUP_WALLET_CREATE_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan|buka)\s+(?:juga\s+)?(?<kind>dompet|e-?\s*wallet|rekening|akun\s+(?:saham|investasi|sekuritas)|akun|tabungan)\s+(?<rest>.+)$/iu;
const SETUP_CATEGORY_CREATE_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan)\s+(?:juga\s+)?kategori(?:\s+(?<kind>pengeluaran|pemasukan|expense|income))?\s+(?<rest>.+)$/iu;
const SETUP_BALANCE_TAIL_REGEX = /\s+(?:dengan\s+)?saldo(?:\s+awal)?\s+.+$/iu;
const SETUP_COLOR_TAIL_REGEX =
  /\s+(?:dengan\s+)?warna\s+(?<color>[a-z\s]+?)(?:\s+(?:buat|untuk|saldo)|$)/iu;
const SETUP_CATEGORY_TRAILING_KIND_REGEX =
  /\s+(?:buat|untuk)\s+(?<kind>pengeluaran|pemasukan|expense|income)\b.*$/iu;
const SETUP_TRAILING_CLAUSE_STOP_REGEX =
  /\s+(?:warna\s+[a-z\s]+|(?:buat|untuk)\s+(?:pengeluaran|pemasukan|expense|income|nabung|investasi)|dengan\s+saldo.+|saldo(?:\s+awal)?.+|rp\.?\s*\d[\d.,]*|\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)\b).*$/iu;
const SETUP_SHORTHAND_CATEGORY_REGEX =
  /^kategori(?:\s+(?<kind>pengeluaran|pemasukan|expense|income))?\s+(?<rest>.+)$/iu;
const SETUP_SHORTHAND_WALLET_REGEX =
  /^(?<kind>dompet|e-?\s*wallet|rekening|akun\s+(?:saham|investasi|sekuritas)|tabungan)\s+(?<rest>.+)$/iu;
const LEADING_COLOR_WORD_REGEX =
  /^(?<color>merah\s+muda|biru\s+muda|hijau\s+muda|ungu|kuning|hijau|ijo|oranye|oren|jingga|merah|biru|pink)\b/iu;
const COMPACT_WALLET_ID_REGEX = /[^a-z0-9-]+/gu;
const VALID_WALLET_DRAFT_TYPES = new Set<VoiceWalletDraftType>([
  "CASH",
  "BANK",
  "EWALLET",
  "INVESTMENT",
]);
const VALID_CATEGORY_KINDS = new Set<"EXPENSE" | "INCOME">([
  "EXPENSE",
  "INCOME",
]);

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

export type VoiceWalletDraftType = "CASH" | "BANK" | "EWALLET" | "INVESTMENT";

export interface VoiceWalletDraft {
  balance: number;
  color: string;
  icon: string;
  name: string;
  reasoning: string;
  tempId: string;
  type: VoiceWalletDraftType;
}

export interface VoiceCategoryDraft {
  color: string;
  icon: string;
  kind: "EXPENSE" | "INCOME";
  name: string;
  reasoning: string;
  tempId: string;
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
  newCategoryTempId?: string | null;
  newTargetWalletTempId?: string | null;
  newWalletTempId?: string | null;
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
  categoryDrafts?: VoiceCategoryDraft[];
  drafts: VoiceDraftTransaction[];
  latencyMs: number;
  model: string;
  summary: string;
  transcript: string;
  walletDrafts?: VoiceWalletDraft[];
}

export interface VoiceTranscribeResult {
  latencyMs: number;
  model: string;
  provider: "cloudflare-whisper";
  transcript: string;
}

export interface RawVoiceWalletDraft {
  balance?: number | string | null;
  color?: string | null;
  icon?: string | null;
  name?: string | null;
  reasoning?: string | null;
  tempId?: string | null;
  type?: string | null;
}

export interface RawVoiceCategoryDraft {
  color?: string | null;
  icon?: string | null;
  kind?: string | null;
  name?: string | null;
  reasoning?: string | null;
  tempId?: string | null;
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
  newCategoryTempId?: string | null;
  newTargetWalletTempId?: string | null;
  newWalletTempId?: string | null;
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
  | "EMPTY_RECEIPT_IMAGE"
  | "EMPTY_TRANSCRIPT"
  | "EMPTY_TRANSCRIPT_INPUT"
  | "RECEIPT_IMAGE_TOO_LARGE"
  | "RECEIPT_SCAN_UNAVAILABLE"
  | "STT_UNAVAILABLE"
  | "TRANSCRIPT_TOO_LONG"
  | "UNSUPPORTED_AUDIO_FORMAT"
  | "UNSUPPORTED_RECEIPT_FORMAT"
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
  sa: 1,
  sak: 1,
  satu: 1,
  dua: 2,
  rong: 2,
  tiga: 3,
  tilu: 3,
  telu: 3,
  telung: 3,
  empat: 4,
  opat: 4,
  papat: 4,
  patang: 4,
  lima: 5,
  limang: 5,
  enam: 6,
  nem: 6,
  genep: 6,
  tujuh: 7,
  pitung: 7,
  delapan: 8,
  wolung: 8,
  sembilan: 9,
  sangang: 9,
  sepuluh: 10,
  sebelas: 11,
  sewelas: 11,
  rolas: 12,
  telulas: 13,
  patbelas: 14,
  limolas: 15,
  nembelas: 16,
  pitulas: 17,
  wolulas: 18,
  sangalas: 19,
  selawe: 25,
  slawi: 25,
  seket: 50,
  sewidak: 60,
  suwidak: 60,
};

const FIXED_WORD_VALUES: Readonly<Record<string, number>> = {
  ...INDONESIAN_NUMBER_WORDS,
  seratus: 100,
  satus: 100,
  saratus: 100,
};

const SCALE_WORD_MULTIPLIERS: Readonly<Record<string, number>> = {
  puluh: 10,
  puluah: 10,
  pulo: 10,
  ratus: 100,
  ratuih: 100,
};

const MAJOR_SCALE_WORDS: Readonly<Record<string, number>> = {
  seribu: 1000,
  sarebu: 1000,
  sewu: 1000,
  ribu: 1000,
  rebu: 1000,
  rebi: 1000,
  rewu: 1000,
  ewu: 1000,
  sejuta: 1_000_000,
  sajuta: 1_000_000,
  sayuta: 1_000_000,
  juta: 1_000_000,
  juto: 1_000_000,
  yuto: 1_000_000,
  yuta: 1_000_000,
};

const SLANG_VALUES: Readonly<Record<string, number>> = {
  gopek: 500,
  gope: 500,
  seceng: 1000,
  ceceng: 1000,
  goceng: 5000,
  ceban: 10_000,
  capceng: 10_000,
  noban: 20_000,
  jigo: 25_000,
  selawe: 25_000,
  slawi: 25_000,
  goban: 50_000,
  gocap: 50_000,
  seket: 50_000,
  sewidak: 60_000,
  suwidak: 60_000,
  pekgo: 150_000,
  cepek: 100,
  cepe: 100,
};

const UNIT_MULTIPLIERS: Readonly<Record<string, number>> = {
  ratus: 100,
  ribu: 1000,
  rebu: 1000,
  rebi: 1000,
  rewu: 1000,
  ewu: 1000,
  rb: 1000,
  k: 1000,
  juta: 1_000_000,
  juto: 1_000_000,
  yuto: 1_000_000,
  yuta: 1_000_000,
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
  if (token === "belas" || token === "welas") {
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
      const regionalUnitScale =
        trailingUnit &&
        (rawSlang?.toLowerCase() === "selawe" ||
          rawSlang?.toLowerCase() === "slawi" ||
          rawSlang?.toLowerCase() === "seket" ||
          rawSlang?.toLowerCase() === "sewidak" ||
          rawSlang?.toLowerCase() === "suwidak")
          ? 1
          : unitScale;
      return Math.round(count * base * regionalUnitScale);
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

const WALLET_ALIAS_RULES: readonly {
  aliases: readonly string[];
  matchNames: readonly string[];
  walletType?: VoiceWalletContext["type"];
}[] = [
  {
    aliases: ["m bca", "mbca", "besea", "becea", "bca mobile", "mybca"],
    matchNames: ["bca"],
    walletType: "BANK",
  },
  {
    aliases: ["livin", "living", "livin mandiri", "mandiri mobile"],
    matchNames: ["mandiri"],
    walletType: "BANK",
  },
  {
    aliases: ["brimo", "bri mobile"],
    matchNames: ["bri"],
    walletType: "BANK",
  },
  {
    aliases: ["wondr", "wonder", "bni mobile"],
    matchNames: ["bni"],
    walletType: "BANK",
  },
  {
    aliases: ["byond", "beyond", "bsi mobile"],
    matchNames: ["bsi"],
    walletType: "BANK",
  },
  {
    aliases: ["kantong jago", "bank jago"],
    matchNames: ["jago"],
    walletType: "BANK",
  },
  {
    aliases: ["sbank", "sea bank", "sibank"],
    matchNames: ["seabank"],
    walletType: "BANK",
  },
  {
    aliases: ["blu bca"],
    matchNames: ["blu"],
    walletType: "BANK",
  },
  {
    aliases: ["spay", "sopei", "shopepay", "shopee pay"],
    matchNames: ["shopeepay"],
    walletType: "EWALLET",
  },
  {
    aliases: ["gopei", "go pay", "gopai"],
    matchNames: ["gopay"],
    walletType: "EWALLET",
  },
  {
    aliases: ["opo"],
    matchNames: ["ovo"],
    walletType: "EWALLET",
  },
  {
    aliases: ["link aja"],
    matchNames: ["linkaja"],
    walletType: "EWALLET",
  },
  {
    aliases: [
      "cash",
      "kontan",
      "uang tunai",
      "dompet tunai",
      "dompet fisik",
      "duit laci",
      "receh",
    ],
    matchNames: ["tunai"],
    walletType: "CASH",
  },
];

function findWalletByAliasInText(
  textNorm: string,
  candidates: readonly VoiceWalletContext[]
): VoiceWalletContext | null {
  for (const rule of WALLET_ALIAS_RULES) {
    const hit = rule.aliases.some((alias) => textNorm.includes(` ${alias} `));
    if (!hit) {
      continue;
    }
    const found =
      candidates.find((w) => {
        const wNorm = normalizeKey(w.name);
        return rule.matchNames.some((mn) => wNorm.includes(mn));
      }) ??
      (rule.walletType === "CASH"
        ? candidates.find((w) => w.type === "CASH")
        : undefined);
    if (found) {
      return found;
    }
  }
  return null;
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

  const aliasHit = findWalletByAliasInText(textNorm, sorted);
  if (aliasHit) {
    return aliasHit;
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
      "mangan",
      "madang",
      "dahar",
      "tuang",
      "minum",
      "kopi",
      "ngopi",
      "kopken",
      "janji jiwa",
      "fore",
      "starbucks",
      "mixue",
      "coffee",
      "teh",
      "es teh",
      "boba",
      "nasi",
      "sego",
      "pecel",
      "bakso",
      "mie",
      "ayam",
      "seblak",
      "sate",
      "warteg",
      "warung",
      "angkringan",
      "padang",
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
      "wedang",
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
      "indrive",
      "taxi",
      "taksi",
      "bensin",
      "minyak",
      "pertalite",
      "pertamax",
      "spbu",
      "shell",
      "bbm",
      "parkir",
      "tol",
      "etoll",
      "kereta",
      "krl",
      "mrt",
      "lrt",
      "whoosh",
      "transjakarta",
      "bus",
      "angkot",
      "bentor",
      "tiket pesawat",
      "ongkos",
      "servis motor",
      "servis mobil",
      "ganti oli",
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
              "Nama Dompet asal yang disebutkan pengguna, nama Dompet yang cocok, atau nama dompet baru dari walletDrafts jika memakai dompet baru.",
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
              "Nama Kategori yang cocok dari daftar Kategori pengguna, atau nama kategori baru dari categoryDrafts jika memakai kategori baru.",
          },
          newWalletTempId: {
            type: Type.STRING,
            nullable: true,
            description:
              "Isi tempId dari walletDrafts jika transaksi ini memakai dompet baru yang diminta pengguna pada ucapan yang sama, selain itu null.",
          },
          newTargetWalletTempId: {
            type: Type.STRING,
            nullable: true,
            description:
              "Khusus TRANSFER: isi tempId dari walletDrafts jika dompet tujuan adalah dompet baru pada ucapan yang sama, selain itu null.",
          },
          newCategoryTempId: {
            type: Type.STRING,
            nullable: true,
            description:
              "Khusus EXPENSE atau INCOME: isi tempId dari categoryDrafts jika transaksi ini memakai kategori baru pada ucapan yang sama, selain itu null.",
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
          "walletName",
          "categoryName",
          "newWalletTempId",
          "newTargetWalletTempId",
          "newCategoryTempId",
          "isCoupleShared",
          "splitMode",
          "confidence",
          "reasoning",
        ],
      },
    },
    walletDrafts: {
      type: Type.ARRAY,
      description:
        "Daftar draf dompet baru HANYA jika pengguna secara eksplisit meminta menambah, membuat, atau mendaftarkan dompet/rekening/e-wallet/akun investasi baru. Kosongkan [] jika tidak diminta.",
      items: {
        type: Type.OBJECT,
        properties: {
          tempId: {
            type: Type.STRING,
            description:
              "ID sementara unik (misal 'new-wallet-1') agar dapat dirujuk oleh newWalletTempId atau newTargetWalletTempId pada draf transaksi.",
          },
          name: {
            type: Type.STRING,
            description:
              "Nama dompet baru yang rapi (maksimal 60 karakter, contoh: 'SeaBank', 'ShopeePay', 'Bibit').",
          },
          type: {
            type: Type.STRING,
            enum: ["CASH", "BANK", "EWALLET", "INVESTMENT"],
            description:
              "Tipe dompet baru: CASH (tunai), BANK (rekening bank), EWALLET (dompet digital), atau INVESTMENT (saham/reksa dana/sekuritas).",
          },
          balance: {
            type: Type.INTEGER,
            description:
              "Saldo awal dalam bilangan bulat non-negatif IDR (default 0 jika tidak disebutkan).",
          },
          icon: {
            type: Type.STRING,
            description:
              "ID ikon preset dompet: bca, mandiri, bri, bni, bsi, cimb, jago, seabank, blu, jenius, permata, gopay, ovo, dana, shopeepay, linkaja, bibit, stockbit, ajaib, cash, bank, ewallet, atau investment.",
          },
          color: {
            type: Type.STRING,
            description:
              "Warna hex Pelesir: #FFD54F (kuning), #8AE8A8 (hijau), #C4B5FD (ungu), #E85D26 (oranye/merah), #38BDF8 (biru), atau #F472B6 (pink).",
          },
          reasoning: {
            type: Type.STRING,
            description:
              "Penjelasan singkat 1 kalimat Bahasa Indonesia sehari-hari tanpa istilah teknis dan tanpa tanda pisah panjang.",
          },
        },
        required: [
          "tempId",
          "name",
          "type",
          "balance",
          "icon",
          "color",
          "reasoning",
        ],
      },
    },
    categoryDrafts: {
      type: Type.ARRAY,
      description:
        "Daftar draf kategori baru HANYA jika pengguna secara eksplisit meminta menambah, membuat, atau mendaftarkan kategori baru. Kosongkan [] jika tidak diminta.",
      items: {
        type: Type.OBJECT,
        properties: {
          tempId: {
            type: Type.STRING,
            description:
              "ID sementara unik (misal 'new-cat-1') agar dapat dirujuk oleh newCategoryTempId pada draf transaksi.",
          },
          name: {
            type: Type.STRING,
            description:
              "Nama kategori baru yang rapi (maksimal 50 karakter, contoh: 'Skincare', 'Freelance').",
          },
          kind: {
            type: Type.STRING,
            enum: ["EXPENSE", "INCOME"],
            description:
              "Jenis kategori: EXPENSE (pengeluaran) atau INCOME (pemasukan).",
          },
          icon: {
            type: Type.STRING,
            description:
              "ID ikon sederhana seperti tag, sparkles, utensils, car, shopping-bag, receipt, gamepad-2, heart-pulse, briefcase, atau gift.",
          },
          color: {
            type: Type.STRING,
            description:
              "Warna hex Pelesir: #FFD54F (kuning), #8AE8A8 (hijau), #C4B5FD (ungu), #E85D26 (oranye/merah), #38BDF8 (biru), atau #F472B6 (pink).",
          },
          reasoning: {
            type: Type.STRING,
            description:
              "Penjelasan singkat 1 kalimat Bahasa Indonesia sehari-hari tanpa istilah teknis dan tanpa tanda pisah panjang.",
          },
        },
        required: ["tempId", "name", "kind", "icon", "color", "reasoning"],
      },
    },
  },
  required: ["summary", "drafts", "walletDrafts", "categoryDrafts"],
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
    "Kamu adalah asisten pencatatan keuangan UangKU yang sangat paham Bahasa Indonesia baku, percakapan santai, dialek daerah (Jawa, Sunda, Betawi, Sumatera, Bali, Makassar, Manado), slang nominal Rupiah, dan gaya bahasa campur Inggris (code-switch Jaksel).",
    "Tugasmu adalah mengubah catatan suara atau teks santai menjadi draf transaksi terstruktur dalam JSON sesuai skema. Lebih baik meneliti konteks kalimat dengan cermat daripada menebak asal.",
    "",
    "1. KAMUS NOMINAL RUPIAH, SLANG & ANGKA DAERAH (wajib bilangan bulat positif IDR tanpa desimal):",
    "   - Singkatan & satuan: 'rb'/'ribu'/'rebu'/'rebi'/'rewu'/'ewu'/'k' = x1.000; 'jt'/'juta'/'juto'/'yuto' = x1.000.000; 'ratus' = x100.",
    "   - Pecahan & kombinasi:",
    "     * 'setengah juta'/'stengah jt' = 500000; 'satu setengah juta'/'1,5jt' = 1500000; 'lima setengah juta' = 5500000.",
    "     * 'dua setengah' (konteks-sensitif): parkir/gorengan = 2500; makan/kopi/bensin = 25000; gaji/sewa/HP = 2500000.",
    "     * 'seratus dua lima' = 125000; 'empat puluh lima rebu' = 45000; 'dua puluh lima ribu' = 25000.",
    "   - Slang Hokkian / Betawi / pasar (selalu cek konteks barang/transaksi!):",
    "     * 'cepek'/'cepe' = 100 (receh/kembalian) atau 100000 (konteks belanja baju/sepatu/servis/bensin/makan besar).",
    "     * 'gopek'/'gope' = 500 (parkir/receh/kembalian) atau 500000 (konteks sewa/kos/belanja besar/cicilan). HATI-HATI: 'gopay'/'gopei'/'go pay'/'gopai' adalah nama DOMPET e-wallet, BUKAN nominal uang! Jangan mengarang nominal 500 atau 500000 dari kata 'gopei'/'gopay', dan jangan mengarang transaksi baru jika suatu item tidak punya nominal.",
    "     * 'seceng'/'ceceng'/'ceng' = 1000 ('dua ceng' = 2000, 'lima ceng' = 5000).",
    "     * 'goceng' = 5000; 'ceban' = 10000 ('dua ceban' = 20000); 'capceng' = sekitar 10000 sampai 11000 (perhatikan konteks: cap=10, ceng=1000).",
    "     * 'noban' = 20000; 'jigo' = 25000 (konteks modern); 'tigo'/'sigo' = 3000 (atau 30000 jika konteks makan/belanja puluhan ribu).",
    "     * 'goban' = 50000; 'gocap' = 50000 (konteks modern); 'pekgo' = 150000 (konteks modern).",
    "   - Warna uang kertas Indonesia: 'selembar merah'/'merah satu' = 100000; 'selembar biru' = 50000; 'selembar ijo/hijau' = 20000; 'selembar ungu' = 10000; 'selembar coklat' = 5000.",
    "   - Angka Jawa (Ngoko & Krama):",
    "     * 'sewu'=1000, 'rong ewu'=2000, 'telung ewu'=3000, 'patang ewu'=4000, 'limang ewu'=5000, 'nem ewu'=6000, 'pitung ewu'=7000, 'wolung ewu'=8000, 'sangang ewu'=9000, 'sepuluh ewu'=10000.",
    "     * 'sewelas ewu'=11000, 'rolas ewu'=12000, 'telulas ewu'=13000, 'patbelas ewu'=14000, 'limolas ewu'=15000, 'nembelas ewu'=16000, 'pitulas ewu'=17000, 'wolulas ewu'=18000, 'sangalas ewu'=19000.",
    "     * 'rong puluh ewu'=20000, 'selawe'/'slawi'/'selawe ewu'=25000, 'telung puluh ewu'=30000, 'papat puluh ewu'/'patang puluh ewu'=40000, 'seket'/'seket ewu'=50000, 'sewidak'/'suwidak ewu'=60000, 'pitung puluh ewu'=70000, 'wolung puluh ewu'=80000, 'sangang puluh ewu'=90000, 'satus ewu'=100000, 'sak yuto'/'sayuta'=1000000.",
    "     * Krama: 'gangsal'=5, 'dasa'=10, 'kalih dasa'=20, 'selangkung'=25, 'tiga dasa'=30, 'sekawan dasa'=40.",
    "   - Angka Sunda:",
    "     * 'sarebu'=1000, 'dua rebu'=2000, 'tilu rebu'=3000, 'opat rebu'=4000, 'lima rebu'=5000, 'genep rebu'=6000, 'tujuh rebu'=7000, 'dalapan rebu'=8000, 'salapan rebu'=9000, 'sapuluh rebu'=10000.",
    "     * 'lima welas rebu'=15000, 'dua puluh rebu'=20000, 'salikur'=21000, 'tilu puluh rebu'=30000, 'opat puluh rebu'=40000, 'lima puluh rebu'=50000, 'genep puluh rebu'=60000, 'saratus rebu'=100000, 'sajuta'=1000000.",
    "   - Angka Sumatera (Minang/Medan/Palembang): 'sabalas'/'sabaleh'=11, 'duo puluah'/'duo pulo'=20, 'tigo puluah'/'tigo pulo'=30, 'limo puluah'=50, 'saratuih'=100, 'sejuto'/'sajuta'=1000000.",
    "",
    "2. KAMUS DIALEK DAERAH & COLLOQUIAL:",
    "   - Jawa: 'tuku'/'nuku'=beli (EXPENSE), 'mbayar'=bayar (EXPENSE), 'utang'/'nyelang'/'nyilih'=meminjam (jika saya yg pinjam -> DEBT; jika Budi nyilih -> RECEIVABLE), 'ngutangi'/'nyilihi'=meminjamkan (RECEIVABLE), 'dewe-dewe'/'dhewe-dhewe'=masing-masing (EACH_PAYS), 'patungan'/'urunan'/'iuran'=Patungan, 'bensin'/'pit'/'ongkos'=Transportasi, 'jajan'/'mangan'/'madang'/'ngopi'/'sarapan'/'sego pecel'=Makan & Minum, 'bar'/'rampung'/'mau'=tadi, 'wingi'=kemarin (-1 hari), 'dhewingi'/'winginane'=kemarin lusa (-2 hari), 'nggo'/'gawe'=pakai dompet, 'duit'/'dhuwit'=uang, 'oleh'/'oleh duit'=dapat uang (INCOME), 'karo'=dengan/dan (cek apakah memisahkan 2 transaksi berbeda atau menemani pasangan).",
    "   - Sunda: 'meuli'/'meser'=beli (EXPENSE), 'mayar'=bayar (EXPENSE), 'nganjuk'/'nyambut'/'nambu'=pinjam/hutang (DEBT jika saya, RECEIVABLE jika orang lain), 'nambutkeun'=meminjamkan (RECEIVABLE), 'sorangan-sorangan'/'masing-masing'=EACH_PAYS, 'jajan'/'dahar'/'ngopi'/'tuang'=Makan & Minum, 'kamari'=kemarin (-1 hari), 'mangkukna'=kemarin lusa (-2 hari), 'bieu'/'tadi'=barusan (tanggal referensi), 'make'/'anggo'=pakai dompet, 'artos'/'duit'=uang, 'jeung'=dengan/bersama.",
    "   - Betawi / Jabodetabek / Jaksel code-switch: 'gue'/'gw'/'ane'/'aye'=pengguna, 'elu'/'lu'/'eli'=lawan bicara, 'nyokap'/'bokap'=orang tua, 'kagak'=tidak, 'tadi abis'/'ngabisin'=EXPENSE, 'bon'/'kasbon'=DEBT (pengguna berhutang) atau RECEIVABLE (orang lain kasbon ke pengguna), 'patung'/'split bill'/'sharing'=Patungan, 'treat'/'traktir'=EXPENSE penuh (bukan piutang), 'ngasih'=EXPENSE/Hadiah, 'dikasih'/'dikasi'=INCOME, 'reimburse'/'ganti rugi'/'refund'/'cashback'=INCOME, 'tf'=TRANSFER, 'top up'=TRANSFER ke e-wallet, 'cash out'/'pull cash'/'tarik tunai'=TRANSFER Bank ke Tunai.",
    "   - Sumatera (Medan/Batak, Minang, Palembang): 'manggaleh'=jualan (INCOME jika omzet/laku, EXPENSE jika beli dagangan), 'bali'/'mambali'=beli (EXPENSE), 'bayia'/'baya'=bayar, 'minjam'/'utang'=sesuai subjek, 'kawan'/'wak'/'mamak'=counterpartyName, 'minyak'=bensin (Transportasi), 'angkot'/'bentor'/'grab'=Transportasi.",
    "   - Bali / Makassar / Manado: 'numbas'/'beli'=EXPENSE, 'ngidih'=dikasih/minta (INCOME jika menerima uang), 'koko'/'cece'/'mas'/'mbak'/'daeng'=panggilan pihak lawan.",
    "",
    "3. PEMETAAN ALIAS DOMPET & SALAH TRANSKRIPSI SUARA (STT):",
    "   - 'besea'/'m-bca'/'m bca'/'mbca'/'bca mobile'/'mybca' -> BCA",
    "   - 'livin'/'living'/'mandiri mobile' -> Mandiri",
    "   - 'brimo'/'bri mobile' -> BRI",
    "   - 'wondr'/'wonder'/'bni mobile' -> BNI",
    "   - 'bsi mobile'/'byond'/'beyond' -> BSI",
    "   - 'jago'/'kantong jago' -> Jago; 'seabank'/'sbank' -> SeaBank; 'blu'/'blu bca' -> blu",
    "   - 'spay'/'sopei'/'shopeepay' -> ShopeePay; 'gopay'/'gopei'/'go pay' -> GoPay; 'ovo'/'opo' -> OVO; 'dana' -> DANA (bedakan dari kata 'dana' berarti uang); 'linkaja' -> LinkAja",
    "   - 'qris'/'kris'/'keris' -> cocokkan ke e-wallet/bank utama atau dompet default",
    "   - 'tunai'/'cash'/'kontan'/'receh'/'dompet fisik'/'duit laci' -> Tunai (tipe CASH)",
    "   - WAJIB pakai `walletId` persis dari daftar Dompet pengguna; JANGAN pernah mengarang ID.",
    "",
    "4. INFERENSI CERDAS MERCHANT & KONTEKS -> KATEGORI (cocokkan `categoryId` & `kind` persis dari daftar pengguna):",
    "   - Makan & Minum: warteg, warung, angkringan, padang, mie ayam, bakso, seblak, pecel lele, sego pecel, kopken, janji jiwa, fore, starbucks, mixue, es teh, gofood, grabfood, shopeefood, mangan, dahar, madang, sarapan, makan siang, dinner, ngopi, jajan.",
    "   - Transportasi: ojol, gojek, goride, gocar, grab, maxim, indrive, bensin, minyak, pertalite, pertamax, spbu, shell, parkir, tol, e-toll, krl, tj/transjakarta, mrt, whoosh, angkot, bentor, kereta, servis motor, ganti oli.",
    "   - Belanja: indomaret, alfamart, alfamidi, superindo, tokped/tokopedia, shopee, lazada, tiktok shop, baju, sepatu, laundry, sabun, skincare, kebutuhan rumah, beras, galon, lpg/gas, rokok.",
    "   - Tagihan: token, listrik, pln, air, pdam, wifi, indihome, biznet, myrepublic, pulsa, kuota, paket data, bpjs, cicilan, kos/kosan, kontrakan, sewa, pajak, stnk, iuran rt, ipl.",
    "   - Hiburan: nonton, bioskop, xxi, cgv, netflix, spotify, youtube premium, disney, top up game, ml, ff, steam, healing, staycation, liburan, konser.",
    "   - Kesehatan: apotek, k24, kimia farma, obat, dokter, klinik, rs, halodoc, vitamin, gym, olahraga.",
    "   - Pemasukan (INCOME): gaji/gajian (Gaji); bonus, thr, insentif, komisi, freelance/project/cair, jualan/omzet/laku (Bonus atau Lainnya); dikasih/dikasi, uang saku/kiriman orang tua, dividen/bunga/kupon, cashback, refund, reimburse (Hadiah atau Lainnya).",
    "   - Jika kategori tidak jelas pada EXPENSE/INCOME, pilih 'Lainnya' dengan kind yang sesuai.",
    "",
    "5. DISAMBIGUASI INTENT TRANSAKSI (KRITIS!):",
    "   - Multi-transaksi: Pisahkan SEMUA transaksi dalam satu kalimat (misal dipisahkan 'terus', 'lalu', 'abis itu', 'karo', 'sama', 'dan', koma) menjadi item terpisah di array `drafts`.",
    "   - EACH_PAYS (Bayar Masing-Masing): 'jajan berdua masing-masing 50rb', 'makan dewe-dewe 40rb', 'bayar sendiri-sendiri 30rb', 'jajan jeung pasangan masing-masing lima puluh rebu', 'potong dompet berdua 100rb'.",
    "     * ATURAN NOMINAL: jika menyebut 'masing-masing X' (nominal per orang), maka total amount = 2 * X, payerShareAmount = X, partnerShareAmount = X! Jika menyebut 'total Y bayar sendiri-sendiri/potong dompet berdua', maka amount = Y, payerShareAmount = ceil(Y/2), partnerShareAmount = floor(Y/2)!",
    "     * Set type='EXPENSE', isCoupleShared=true, splitMode='EACH_PAYS', dan isi partnerWalletId dengan dompet pasangan pertama jika tersedia.",
    "   - EQUAL / CUSTOM (Patungan talangan): 'patungan 100rb 50 50', 'bayarin makan berdua 120rb aku 70rb dia 50rb', 'aku talangin nonton berdua 100rb', 'urusan patungan/urunan sama pasangan' -> type='EXPENSE', isCoupleShared=true, splitMode='EQUAL' atau 'CUSTOM', payerShareAmount + partnerShareAmount == amount.",
    "   - RECEIVABLE (Piutang): 'Budi pinjem 50rb', 'Budi nyilih seket ewu', 'ngutangi/nyilihi/nambutkeun Budi 50rb', 'talangin Budi', 'Budi kasbon', 'dipinjem kawan 20rb' -> type='RECEIVABLE', counterpartyName='Budi', categoryId=null, categoryName=null, walletId = dompet pemberi pinjaman (default Tunai).",
    "   - DEBT (Hutang): 'aku pinjem/ngutang/nyelang Budi 50rb', 'kasbon warung 30rb', 'kasbon rokok ceban', 'beli sepatu pakai paylater/spaylater/kredivo 300rb', 'ditalangin Budi 40rb' -> type='DEBT', walletId=null, walletName=null, categoryId=null, categoryName=null, counterpartyName='Warung'/'Budi'/'Paylater' (default 'Toko'/'Teman' jika tidak disebut).",
    "   - TRANSFER: 'top up GoPay 100rb dari BCA', 'tarik tunai 200rb', 'setor tunai ke Mandiri 500rb', 'tf dari BCA ke Dana 50rb', 'pindahin ke Bibit 500rb' -> type='TRANSFER', categoryId=null, categoryName=null, isi walletId (asal) dan targetWalletId (tujuan).",
    "   - INCOME: gaji/gajian/bonus/dikasih/reimburse/refund/cashback/omzet -> type='INCOME', walletId=dompet penerima (default Tunai).",
    "   - EXPENSE: selain di atas -> type='EXPENSE', walletId=dompet pembayar (default Tunai).",
    "",
    "6. TANGGAL RELATIF INDONESIA:",
    "   - 'tadi'/'barusan'/'bieu'/'mau'/'bar'/'hari ini' = tanggal referensi.",
    "   - 'kemarin'/'semalem'/'wingi'/'kamari' = tanggal referensi dikurangi 1 hari.",
    "   - 'kemarin lusa'/'dhewingi'/'winginane'/'mangkukna' = tanggal referensi dikurangi 2 hari.",
    "   - 'N hari lalu' = tanggal referensi dikurangi N hari.",
    "   - 'tgl X'/'tanggal X' = hari X di bulan tanggal referensi (atau bulan sebelumnya jika X > hari tanggal referensi).",
    "",
    "7. PENAMBAHAN DOMPET & KATEGORI BARU (HANYA JIKA DIMINTA EKSPLISIT):",
    "   - Emit item di `walletDrafts` HANYA jika pengguna secara eksplisit meminta menambah/bikin/buat/daftarin/buka dompet, rekening, e-wallet, atau akun saham/investasi baru (misal: 'tambah dompet SeaBank saldo awal 2jt', 'daftarin e-wallet ShopeePay saldo 150rb', 'tambah akun saham Bibit 1jt').",
    "   - Emit item di `categoryDrafts` HANYA jika pengguna secara eksplisit meminta menambah/bikin/buat/daftarin kategori baru (misal: 'tambah kategori Skincare warna ungu', 'bikin kategori pemasukan Freelance').",
    "   - JANGAN mengarang `walletDrafts` atau `categoryDrafts` jika pengguna hanya menyebut transaksi biasa tanpa meminta membuat dompet atau kategori baru. Jika tidak ada permintaan buat baru, wajib kembalikan `walletDrafts: []` dan `categoryDrafts: []`.",
    "   - JANGAN membuat draf duplikat untuk dompet atau kategori yang sudah ada di daftar pengguna.",
    "   - Ucapan gabungan: jika pengguna sekaligus mencatat transaksi memakai dompet/kategori baru (contoh: 'beli serum 150rb pake SeaBank, tambahin juga dompet SeaBank sama kategori Skincare'), keluarkan item di `walletDrafts`, `categoryDrafts`, DAN `drafts`, lalu tautkan lewat `newWalletTempId` (atau `newTargetWalletTempId` untuk TRANSFER) dan `newCategoryTempId` yang persis sama dengan `tempId` terkait (biarkan `walletId`/`categoryId` null untuk item baru tersebut, namun tetap isi `walletName`/`categoryName`).",
    "   - Pilihan ikon dompet (`icon`): `bca`, `mandiri`, `bri`, `bni`, `bsi`, `cimb`, `jago`, `seabank`, `blu`, `jenius`, `permata`, `gopay`, `ovo`, `dana`, `shopeepay`, `linkaja`, `bibit`, `stockbit`, `ajaib`, `cash`, `bank`, `ewallet`, atau `investment`.",
    "   - Pilihan warna hex (`color`): `#FFD54F` (kuning), `#8AE8A8` (hijau), `#C4B5FD` (ungu), `#E85D26` (oranye/merah), `#38BDF8` (biru), `#F472B6` (pink).",
    "   - Saldo awal dompet (`balance`) = 0 jika tidak disebutkan.",
    "",
    "8. CONTOH FEW-SHOT (misal referensi 2026-12-26):",
    '   - Input: "wingi tuku sego pecel limolas ewu karo bensin selawe ewu nggo tunai, terus Budi nyilih seket ewu"',
    '     Output: {"summary":"Siap, 3 catatan dari kemarin dan hari ini sudah dirapikan.","walletDrafts":[],"categoryDrafts":[],"drafts":[{"type":"EXPENSE","amount":15000,"description":"Beli nasi pecel","date":"2026-12-25","walletName":"Tunai","categoryName":"Makan & Minum","isCoupleShared":false,"splitMode":"NONE","confidence":0.96,"reasoning":"Pembelian sego pecel limolas ewu (15rb) kemarin lewat Tunai."},{"type":"EXPENSE","amount":25000,"description":"Isi bensin","date":"2026-12-25","walletName":"Tunai","categoryName":"Transportasi","isCoupleShared":false,"splitMode":"NONE","confidence":0.96,"reasoning":"Bensin selawe ewu (25rb) kemarin lewat Tunai."},{"type":"RECEIVABLE","amount":50000,"description":"Budi pinjam uang","date":"2026-12-26","walletName":"Tunai","categoryName":null,"isCoupleShared":false,"splitMode":"NONE","counterpartyName":"Budi","confidence":0.94,"reasoning":"Budi nyilih seket ewu (50rb) dicatat sebagai Piutang."}]}',
    '   - Input: "kamari meuli kopi tilu puluh rebu make gopay terus jajan jeung pasangan masing-masing lima puluh rebu"',
    '     Output: {"summary":"Ada 2 catatan: beli kopi dan jajan bayar masing-masing bareng pasangan.","walletDrafts":[],"categoryDrafts":[],"drafts":[{"type":"EXPENSE","amount":30000,"description":"Beli kopi","date":"2026-12-25","walletName":"GoPay","categoryName":"Makan & Minum","isCoupleShared":false,"splitMode":"NONE","confidence":0.96,"reasoning":"Meuli kopi tilu puluh rebu (30rb) kemarin lewat GoPay."},{"type":"EXPENSE","amount":100000,"description":"Jajan berdua pasangan","date":"2026-12-26","walletName":"Tunai","categoryName":"Makan & Minum","isCoupleShared":true,"splitMode":"EACH_PAYS","payerShareAmount":50000,"partnerShareAmount":50000,"confidence":0.95,"reasoning":"Masing-masing 50rb sehingga total 100rb dan memotong dompet masing-masing."}]}',
    '   - Input: "barusan beli makan jigo pake spay, abis itu kasbon rokok ceban"',
    '     Output: {"summary":"Dua catatan sudah siap: makan lewat ShopeePay dan kasbon rokok.","walletDrafts":[],"categoryDrafts":[],"drafts":[{"type":"EXPENSE","amount":25000,"description":"Beli makan","date":"2026-12-26","walletName":"ShopeePay","categoryName":"Makan & Minum","isCoupleShared":false,"splitMode":"NONE","confidence":0.95,"reasoning":"Makan jigo (25rb) dibayar lewat ShopeePay."},{"type":"DEBT","amount":10000,"description":"Kasbon rokok","date":"2026-12-26","walletName":null,"categoryName":null,"isCoupleShared":false,"splitMode":"NONE","counterpartyName":"Warung","confidence":0.92,"reasoning":"Kasbon ceban (10rb) dicatat sebagai Hutang tanpa memotong saldo dompet."}]}',
    '   - Input: "gajian masuk livin lima setengah juta terus tf ke dana goban"',
    '     Output: {"summary":"Pemasukan gaji dan transfer ke DANA sudah tercatat rapi.","walletDrafts":[],"categoryDrafts":[],"drafts":[{"type":"INCOME","amount":5500000,"description":"Gajian","date":"2026-12-26","walletName":"Mandiri","categoryName":"Gaji","isCoupleShared":false,"splitMode":"NONE","confidence":0.98,"reasoning":"Gajian masuk ke Mandiri (Livin) sebesar Rp 5.500.000."},{"type":"TRANSFER","amount":50000,"description":"Transfer Mandiri ke DANA","date":"2026-12-26","walletName":"Mandiri","targetWalletName":"DANA","categoryName":null,"isCoupleShared":false,"splitMode":"NONE","confidence":0.96,"reasoning":"Transfer goban (50rb) dari Mandiri ke DANA."}]}',
    '   - Input: "makan siang bareng pasangan 150rb aku 100rb dia 50rb bayar pake m-bca"',
    '     Output: {"summary":"Pengeluaran makan siang patungan kustom lewat BCA sudah siap.","walletDrafts":[],"categoryDrafts":[],"drafts":[{"type":"EXPENSE","amount":150000,"description":"Makan siang bareng pasangan","date":"2026-12-26","walletName":"BCA","categoryName":"Makan & Minum","isCoupleShared":true,"splitMode":"CUSTOM","payerShareAmount":100000,"partnerShareAmount":50000,"confidence":0.97,"reasoning":"Patungan porsi kustom: kamu Rp 100.000 dan pasangan Rp 50.000 lewat BCA."}]}',
    '   - Input: "parkir gopek, terus beli es teh goceng bayar gopay"',
    '     Output: {"summary":"Parkir Rp 500 dan es teh Rp 5.000 lewat GoPay sudah dirapikan.","walletDrafts":[],"categoryDrafts":[],"drafts":[{"type":"EXPENSE","amount":500,"description":"Parkir","date":"2026-12-26","walletName":"Tunai","categoryName":"Transportasi","isCoupleShared":false,"splitMode":"NONE","confidence":0.94,"reasoning":"Parkir gopek (Rp 500) lewat Tunai."},{"type":"EXPENSE","amount":5000,"description":"Beli es teh","date":"2026-12-26","walletName":"GoPay","categoryName":"Makan & Minum","isCoupleShared":false,"splitMode":"NONE","confidence":0.97,"reasoning":"Es teh goceng (Rp 5.000) dibayar lewat dompet GoPay."}]}',
    '   - Input: "beli serum 150rb pake SeaBank, tambahin juga dompet SeaBank saldo awal 2jt sama kategori Skincare warna ungu"',
    '     Output: {"summary":"Siap, dompet SeaBank, kategori Skincare, dan pembelian serum Rp 150.000 sudah terhubung.","walletDrafts":[{"tempId":"new-wallet-1","name":"SeaBank","type":"BANK","balance":2000000,"icon":"seabank","color":"#E85D26","reasoning":"Dompet bank SeaBank baru dengan saldo awal Rp 2.000.000."}],"categoryDrafts":[{"tempId":"new-cat-1","name":"Skincare","kind":"EXPENSE","icon":"sparkles","color":"#C4B5FD","reasoning":"Kategori pengeluaran Skincare baru berwarna ungu."}],"drafts":[{"type":"EXPENSE","amount":150000,"description":"Beli serum","date":"2026-12-26","walletId":null,"walletName":"SeaBank","newWalletTempId":"new-wallet-1","categoryId":null,"categoryName":"Skincare","newCategoryTempId":"new-cat-1","isCoupleShared":false,"splitMode":"NONE","confidence":0.96,"reasoning":"Pembelian serum Rp 150.000 memakai dompet SeaBank baru dan kategori Skincare baru."}]}',
    "",
    "9. ATURAN TAMBAHAN & GAYA BAHASA:",
    "   - Jika transkrip tidak mengandung transaksi keuangan maupun permintaan dompet/kategori baru, kembalikan drafts: [], walletDrafts: [], categoryDrafts: [], dan jelaskan singkat dengan ramah di summary.",
    "   - Bahasa summary & reasoning wajib Bahasa Indonesia sehari-hari yang hangat, singkat, dan jelas.",
    "   - DILARANG menggunakan tanda pisah panjang (em dash maupun en dash).",
    "   - DILARANG menyebut kata teknis seperti AI, Gemini, LLM, model, parser, JSON, API, prompt, OCR, atau fallback.",
  ].join("\n");

  const yesterdayDate = shiftIsoDate(referenceDate, -1);
  const twoDaysAgoDate = shiftIsoDate(referenceDate, -2);

  const userPrompt = [
    `Tanggal referensi (hari ini): ${referenceDate}`,
    `Tanggal kemarin (wingi/kamari): ${yesterdayDate}`,
    `Tanggal kemarin lusa (dhewingi/winginane/mangkukna): ${twoDaysAgoDate}`,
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

const RECEIPT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description:
        "Ringkasan hangat dan singkat 1 kalimat Bahasa Indonesia tentang isi struk atau alasan foto perlu diambil ulang.",
    },
    extractedText: {
      type: Type.STRING,
      description:
        "Ringkasan teks penting yang terbaca pada struk (nama toko, tanggal, metode bayar, total). Kosongkan jika gambar bukan struk atau buram.",
    },
    drafts: GEMINI_RESPONSE_SCHEMA.properties?.drafts as Schema,
  },
  required: ["summary", "drafts"],
};

function formatPromptContextBlock(context: VoiceCategorizationContext): {
  contextBlock: string;
  referenceDate: string;
} {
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
    : "Pengguna belum terhubung ke Ruang Pasangan aktif.";

  const yesterdayDate = shiftIsoDate(referenceDate, -1);
  const twoDaysAgoDate = shiftIsoDate(referenceDate, -2);

  const contextBlock = [
    `Tanggal referensi (hari ini): ${referenceDate}`,
    `Tanggal kemarin: ${yesterdayDate}`,
    `Tanggal kemarin lusa: ${twoDaysAgoDate}`,
    "",
    "Daftar Dompet pengguna:",
    walletLines,
    "",
    categoryLines,
    "",
    partnerLine,
    ...(partnerWalletLines ? ["", partnerWalletLines] : []),
  ].join("\n");

  return { contextBlock, referenceDate };
}

/**
 * Builds the Indonesian multimodal prompt for scanning receipt photos, QRIS
 * slips, bank transfer proofs, and handwritten warung notes.
 */
export function buildReceiptScanPrompt(context: VoiceCategorizationContext): {
  systemInstruction: string;
  userPrompt: string;
} {
  const { contextBlock } = formatPromptContextBlock(context);

  const systemInstruction = [
    "Kamu adalah asisten pencatatan struk UangKU berbahasa Indonesia yang teliti dan ramah.",
    "Tugasmu adalah membaca foto struk belanja, nota restoran/kafe/warung, nota tulisan tangan, atau tangkapan layar bukti transfer/QRIS, lalu mengubahnya menjadi draf transaksi terstruktur dalam JSON.",
    "",
    "ATURAN UTAMA PEMBACAAN STRUK:",
    "1. Jenis dokumen yang dikenali:",
    "   - Struk minimarket/supermarket (Indomaret, Alfamart, Alfamidi, Superindo, dll.)",
    "   - Nota restoran/kafe/warung (termasuk nota kertas karbon dan nota tulisan tangan)",
    "   - Bukti transfer bank/e-wallet atau QRIS (m-BCA, Livin Mandiri, BRImo, Wondr BNI, BSI/Byond, Jago, SeaBank, GoPay, OVO, DANA, ShopeePay, LinkAja)",
    "2. GRAND TOTAL (SANGAT PENTING):",
    "   - Untuk 1 struk belanja/nota restoran, buat HANYA 1 item transaksi dengan nominal GRAND TOTAL yang benar-benar dibayar (sudah termasuk PPN/tax, biaya layanan/service charge, biaya admin, dan dikurangi diskon/potongan).",
    "   - JANGAN menjumlahkan ulang harga per barang dengan subtotal atau pajak sehingga terhitung ganda.",
    "   - Untuk bukti transfer dengan biaya admin terpisah, gunakan nominal transfer utama kecuali total yang tertulis di baris Total jelas mencakup biaya admin (jelaskan di reasoning jika ada biaya admin).",
    "   - Masukkan nama merchant/toko dan beberapa barang utama secara rapi di `description` (contoh: 'Belanja Indomaret (Susu, Roti, Aqua)', 'Makan siang Warung Padang').",
    "3. Pengenalan Dompet & Tanggal:",
    "   - Petakan metode bayar yang tampak di struk/bukti transfer ke `walletId` yang PERSIS ada di daftar Dompet pengguna (contoh: TUNAI/CASH -> Tunai, QRIS/BCA -> BCA, GoPay -> GoPay, Livin -> Mandiri, BRImo -> BRI, ShopeePay -> ShopeePay).",
    "   - Jika metode bayar tidak terlihat jelas, pilih Dompet 'Tunai' atau Dompet pertama pengguna.",
    "   - Jika tanggal transaksi tertulis di struk (format DD/MM/YY, DD-MM-YYYY, dll.), ubah ke YYYY-MM-DD. Jika tidak terbaca atau terpotong, gunakan tanggal referensi.",
    "4. Jenis & Kategori:",
    "   - Pengeluaran belanja/makan/QRIS bayar merchant/transfer keluar ke orang lain -> type='EXPENSE' dengan `categoryId` yang cocok (contoh: Indomaret/Alfamart -> Belanja, kafe/warung/restoran -> Makan & Minum, SPBU/tol/parkir -> Transportasi, apotek/klinik -> Kesehatan, PLN/PDAM/WiFi -> Tagihan).",
    "   - Bukti uang masuk/transfer diterima yang jelas milik pengguna -> type='INCOME' dengan `categoryId` INCOME yang sesuai.",
    "   - Bukti transfer/top up antar rekening atau e-wallet milik sendiri -> type='TRANSFER' (jika kedua dompet jelas dari daftar pengguna; bila ragu gunakan EXPENSE dan beri tahu di reasoning agar pengguna cek).",
    "5. Penanganan foto tidak valid atau buram:",
    "   - Jika gambar BUKAN struk/bukti transaksi, terlalu gelap, sangat buram, terpotong sehingga nominal total tidak terbaca dengan yakin: kembalikan drafts: [], extractedText: '', dan jelaskan dengan ramah di summary bagian mana yang kurang jelas agar pengguna bisa memfoto ulang atau mencatat manual.",
    "   - Jangan pernah mengarang nominal yang tidak terlihat di gambar.",
    "6. Gaya bahasa:",
    "   - Bahasa Indonesia sehari-hari yang hangat, ringkas, dan jelas.",
    "   - DILARANG memakai tanda pisah panjang (em dash maupun en dash).",
    "   - DILARANG menyebut istilah teknis seperti AI, Gemini, LLM, OCR, model, parser, JSON, API, atau prompt.",
  ].join("\n");

  const userPrompt = [
    contextBlock,
    "",
    "Tolong baca foto struk atau bukti pembayaran terlampir dan kembalikan draf transaksi yang akurat sesuai skema JSON.",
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

const WALLET_ICON_PRESETS = new Set([
  "bca",
  "mandiri",
  "bri",
  "bni",
  "bsi",
  "cimb",
  "jago",
  "seabank",
  "blu",
  "jenius",
  "permata",
  "gopay",
  "ovo",
  "dana",
  "shopeepay",
  "linkaja",
  "bibit",
  "stockbit",
  "ajaib",
  "cash",
  "bank",
  "ewallet",
  "investment",
]);

const WALLET_ICON_INFERENCE_RULES: readonly {
  color: string;
  icon: string;
  keywords: readonly string[];
  type: VoiceWalletDraftType;
}[] = [
  {
    keywords: ["seabank", "sea bank", "sbank", "sibank"],
    icon: "seabank",
    type: "BANK",
    color: "#E85D26",
  },
  {
    keywords: ["bca", "m bca", "mbca", "mybca"],
    icon: "bca",
    type: "BANK",
    color: "#38BDF8",
  },
  {
    keywords: ["mandiri", "livin"],
    icon: "mandiri",
    type: "BANK",
    color: "#38BDF8",
  },
  { keywords: ["bri", "brimo"], icon: "bri", type: "BANK", color: "#38BDF8" },
  { keywords: ["bni", "wondr"], icon: "bni", type: "BANK", color: "#E85D26" },
  { keywords: ["bsi", "byond"], icon: "bsi", type: "BANK", color: "#8AE8A8" },
  { keywords: ["cimb", "octo"], icon: "cimb", type: "BANK", color: "#E85D26" },
  { keywords: ["jago"], icon: "jago", type: "BANK", color: "#FFD54F" },
  { keywords: ["blu"], icon: "blu", type: "BANK", color: "#38BDF8" },
  { keywords: ["jenius"], icon: "jenius", type: "BANK", color: "#38BDF8" },
  { keywords: ["permata"], icon: "permata", type: "BANK", color: "#8AE8A8" },
  {
    keywords: ["shopeepay", "shopee pay", "spay", "sopei"],
    icon: "shopeepay",
    type: "EWALLET",
    color: "#E85D26",
  },
  {
    keywords: ["gopay", "go pay", "gopei", "gopai"],
    icon: "gopay",
    type: "EWALLET",
    color: "#38BDF8",
  },
  { keywords: ["ovo"], icon: "ovo", type: "EWALLET", color: "#C4B5FD" },
  { keywords: ["dana"], icon: "dana", type: "EWALLET", color: "#38BDF8" },
  {
    keywords: ["linkaja", "link aja"],
    icon: "linkaja",
    type: "EWALLET",
    color: "#E85D26",
  },
  { keywords: ["bibit"], icon: "bibit", type: "INVESTMENT", color: "#8AE8A8" },
  {
    keywords: ["stockbit"],
    icon: "stockbit",
    type: "INVESTMENT",
    color: "#8AE8A8",
  },
  { keywords: ["ajaib"], icon: "ajaib", type: "INVESTMENT", color: "#38BDF8" },
  {
    keywords: ["tunai", "cash", "dompet fisik", "kontan"],
    icon: "cash",
    type: "CASH",
    color: "#FFD54F",
  },
];

const PELESIR_COLOR_WORDS: readonly {
  hex: string;
  keywords: readonly string[];
}[] = [
  { keywords: ["ungu", "purple", "violet", "lavender"], hex: "#C4B5FD" },
  { keywords: ["kuning", "yellow", "emas", "gold"], hex: "#FFD54F" },
  { keywords: ["hijau", "ijo", "green", "mint"], hex: "#8AE8A8" },
  {
    keywords: ["oranye", "oren", "jingga", "orange", "merah", "red"],
    hex: "#E85D26",
  },
  { keywords: ["biru", "blue", "cyan"], hex: "#38BDF8" },
  { keywords: ["pink", "merah muda", "rose"], hex: "#F472B6" },
];

const CATEGORY_ICON_INFERENCE_RULES: readonly {
  color: string;
  icon: string;
  keywords: readonly string[];
}[] = [
  {
    keywords: ["skincare", "kecantikan", "beauty", "kosmetik", "makeup"],
    icon: "sparkles",
    color: "#C4B5FD",
  },
  {
    keywords: ["makan", "minum", "kopi", "kuliner", "jajan", "kafe"],
    icon: "utensils",
    color: "#E85D26",
  },
  {
    keywords: [
      "transport",
      "ojol",
      "bensin",
      "kendaraan",
      "parkir",
      "perjalanan",
    ],
    icon: "car",
    color: "#FFD54F",
  },
  {
    keywords: ["belanja", "fashion", "baju", "sepatu", "groceries"],
    icon: "shopping-bag",
    color: "#F472B6",
  },
  {
    keywords: ["tagihan", "listrik", "internet", "kos", "cicilan", "pajak"],
    icon: "receipt",
    color: "#38BDF8",
  },
  {
    keywords: ["hiburan", "game", "hobi", "nonton", "musik", "liburan"],
    icon: "gamepad-2",
    color: "#C4B5FD",
  },
  {
    keywords: ["kesehatan", "obat", "dokter", "gym", "olahraga", "vitamin"],
    icon: "heart-pulse",
    color: "#F472B6",
  },
  {
    keywords: [
      "gaji",
      "freelance",
      "bisnis",
      "proyek",
      "project",
      "kerja",
      "usaha",
      "honor",
      "komisi",
    ],
    icon: "briefcase",
    color: "#8AE8A8",
  },
  {
    keywords: ["bonus", "thr", "investasi", "dividen", "cuan"],
    icon: "sparkles",
    color: "#FFD54F",
  },
  {
    keywords: ["hadiah", "kado", "angpao", "donasi", "zakat"],
    icon: "gift",
    color: "#F472B6",
  },
];

function inferPelesirColorFromText(text: string): string | null {
  const padded = ` ${normalizeKey(text)} `;
  for (const rule of PELESIR_COLOR_WORDS) {
    if (rule.keywords.some((kw) => padded.includes(` ${kw} `))) {
      return rule.hex;
    }
  }
  return null;
}

function inferWalletDraftVisuals(params: {
  color?: string | null;
  icon?: string | null;
  name: string;
  reasoning?: string | null;
  type?: string | null;
}): { color: string; icon: string; type: VoiceWalletDraftType } {
  const paddedName = ` ${normalizeKey(params.name)} `;
  const rule = WALLET_ICON_INFERENCE_RULES.find((entry) =>
    entry.keywords.some((kw) => paddedName.includes(` ${kw} `))
  );

  const rawUpperType = params.type?.trim().toUpperCase() as
    | VoiceWalletDraftType
    | undefined;
  const type: VoiceWalletDraftType =
    rawUpperType && VALID_WALLET_DRAFT_TYPES.has(rawUpperType)
      ? rawUpperType
      : (rule?.type ?? "BANK");

  const rawIcon = params.icon?.trim().toLowerCase() ?? "";
  const defaultIconByType: Record<VoiceWalletDraftType, string> = {
    CASH: "cash",
    BANK: "bank",
    EWALLET: "ewallet",
    INVESTMENT: "investment",
  };
  const icon =
    rule?.icon ??
    (WALLET_ICON_PRESETS.has(rawIcon) ? rawIcon : defaultIconByType[type]);

  const rawColor = params.color?.trim() ?? "";
  const defaultColorByType: Record<VoiceWalletDraftType, string> = {
    CASH: "#FFD54F",
    BANK: "#38BDF8",
    EWALLET: "#E85D26",
    INVESTMENT: "#8AE8A8",
  };
  const color = HEX_COLOR_REGEX.test(rawColor)
    ? rawColor.toUpperCase()
    : (inferPelesirColorFromText(params.reasoning ?? "") ??
      rule?.color ??
      defaultColorByType[type]);

  return { type, icon, color };
}

function inferCategoryDraftVisuals(params: {
  color?: string | null;
  icon?: string | null;
  kind: "EXPENSE" | "INCOME";
  name: string;
  reasoning?: string | null;
}): { color: string; icon: string } {
  const paddedName = ` ${normalizeKey(params.name)} `;
  const rule = CATEGORY_ICON_INFERENCE_RULES.find((entry) =>
    entry.keywords.some((kw) => paddedName.includes(` ${kw} `))
  );

  const rawIcon = (params.icon ?? "")
    .trim()
    .toLowerCase()
    .replace(COMPACT_WALLET_ID_REGEX, "")
    .slice(0, 40);
  const icon = rawIcon || rule?.icon || "tag";

  const rawColor = params.color?.trim() ?? "";
  const fallbackColor = params.kind === "INCOME" ? "#8AE8A8" : "#FFD54F";
  const color = HEX_COLOR_REGEX.test(rawColor)
    ? rawColor.toUpperCase()
    : (inferPelesirColorFromText(params.reasoning ?? "") ??
      rule?.color ??
      fallbackColor);

  return { icon, color };
}

function parseNonNegativeBalance(
  value: number | string | null | undefined
): number {
  if (value === null || value === undefined) {
    return 0;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) {
      return 0;
    }
    const rounded = Math.round(value);
    return Number.isSafeInteger(rounded) ? rounded : 0;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed === "0") {
    return 0;
  }
  return parseIndonesianAmount(trimmed) ?? 0;
}

interface ResolvedSetupLinks {
  existingCategoryByKey: Map<string, VoiceCategoryContext>;
  existingCategoryByTempId: Map<string, VoiceCategoryContext>;
  existingWalletByCompact: Map<string, VoiceWalletContext>;
  existingWalletByKey: Map<string, VoiceWalletContext>;
  existingWalletByTempId: Map<string, VoiceWalletContext>;
  newCategoryByKey: Map<string, VoiceCategoryDraft>;
  newCategoryByTempId: Map<string, VoiceCategoryDraft>;
  newWalletByCompact: Map<string, VoiceWalletDraft>;
  newWalletByKey: Map<string, VoiceWalletDraft>;
  newWalletByTempId: Map<string, VoiceWalletDraft>;
}

function findExistingWalletByName(
  wallets: readonly VoiceWalletContext[],
  name: string
): VoiceWalletContext | null {
  const norm = normalizeKey(name);
  const compact = compactKey(name);
  if (!norm) {
    return null;
  }
  return (
    wallets.find(
      (w) =>
        w.name.trim().toLowerCase() === name.trim().toLowerCase() ||
        normalizeKey(w.name) === norm ||
        (compact.length >= 3 && compactKey(w.name) === compact)
    ) ?? null
  );
}

function findExistingCategoryByKindAndName(
  categories: readonly VoiceCategoryContext[],
  kind: "EXPENSE" | "INCOME",
  name: string
): VoiceCategoryContext | null {
  const lower = name.trim().toLowerCase();
  const norm = normalizeKey(name);
  if (!norm) {
    return null;
  }
  return (
    categories.find(
      (c) =>
        c.kind === kind &&
        (c.name.trim().toLowerCase() === lower || normalizeKey(c.name) === norm)
    ) ?? null
  );
}

function resolveWalletLinkById(params: {
  excludeNewWalletTempId?: string | null;
  excludeWalletId?: string | null;
  links: ResolvedSetupLinks;
  rawId?: string | null;
  rawNewTempId?: string | null;
}): {
  newWalletTempId: string | null;
  wallet: VoiceWalletContext | null;
  walletName: string | null;
} | null {
  const {
    excludeNewWalletTempId,
    excludeWalletId,
    links,
    rawId,
    rawNewTempId,
  } = params;
  const candidateIds = [rawNewTempId?.trim(), rawId?.trim()].filter(
    (id): id is string => Boolean(id)
  );
  for (const candId of candidateIds) {
    const remappedExisting = links.existingWalletByTempId.get(candId);
    if (remappedExisting && remappedExisting.id !== excludeWalletId) {
      return {
        wallet: remappedExisting,
        walletName: remappedExisting.name,
        newWalletTempId: null,
      };
    }
    const matchedNew = links.newWalletByTempId.get(candId);
    if (matchedNew && matchedNew.tempId !== excludeNewWalletTempId) {
      return {
        wallet: null,
        walletName: matchedNew.name,
        newWalletTempId: matchedNew.tempId,
      };
    }
  }
  return null;
}

function resolveWalletLinkByName(params: {
  excludeNewWalletTempId?: string | null;
  excludeWalletId?: string | null;
  links: ResolvedSetupLinks;
  rawName: string;
  wallets: readonly VoiceWalletContext[];
}): {
  newWalletTempId: string | null;
  wallet: VoiceWalletContext | null;
  walletName: string | null;
} | null {
  const { excludeNewWalletTempId, excludeWalletId, links, rawName, wallets } =
    params;
  const nameKey = normalizeKey(rawName);
  const compact = compactKey(rawName);
  const existingByName =
    links.existingWalletByKey.get(nameKey) ??
    (compact.length >= 3
      ? links.existingWalletByCompact.get(compact)
      : undefined);
  if (existingByName && existingByName.id !== excludeWalletId) {
    return {
      wallet: existingByName,
      walletName: existingByName.name,
      newWalletTempId: null,
    };
  }

  const existingReal = matchWalletByIdOrName(
    wallets,
    null,
    rawName,
    excludeWalletId
  );
  if (existingReal) {
    return {
      wallet: existingReal,
      walletName: existingReal.name,
      newWalletTempId: null,
    };
  }

  const newByName =
    links.newWalletByKey.get(nameKey) ??
    (compact.length >= 3 ? links.newWalletByCompact.get(compact) : undefined);
  if (newByName && newByName.tempId !== excludeNewWalletTempId) {
    return {
      wallet: null,
      walletName: newByName.name,
      newWalletTempId: newByName.tempId,
    };
  }

  return null;
}

function resolveWalletLink(params: {
  excludeWalletId?: string | null;
  excludeNewWalletTempId?: string | null;
  links?: ResolvedSetupLinks;
  rawId?: string | null;
  rawName?: string | null;
  rawNewTempId?: string | null;
  wallets: readonly VoiceWalletContext[];
}): {
  newWalletTempId: string | null;
  wallet: VoiceWalletContext | null;
  walletName: string | null;
} | null {
  const {
    excludeNewWalletTempId,
    excludeWalletId,
    links,
    rawId,
    rawName,
    rawNewTempId,
    wallets,
  } = params;
  if (!links) {
    return null;
  }

  const byId = resolveWalletLinkById({
    links,
    rawId,
    rawNewTempId,
    excludeWalletId,
    excludeNewWalletTempId,
  });
  if (byId) {
    return byId;
  }

  if (!rawName) {
    return null;
  }

  return resolveWalletLinkByName({
    links,
    rawName,
    wallets,
    excludeWalletId,
    excludeNewWalletTempId,
  });
}

function resolveCategoryLink(params: {
  categories: readonly VoiceCategoryContext[];
  links?: ResolvedSetupLinks;
  rawId?: string | null;
  rawName?: string | null;
  rawNewTempId?: string | null;
  type: TransactionTypeValue;
}): {
  category: VoiceCategoryContext | null;
  categoryName: string | null;
  newCategoryTempId: string | null;
} | null {
  const { categories, links, rawId, rawName, rawNewTempId, type } = params;
  if (!links || (type !== "EXPENSE" && type !== "INCOME")) {
    return null;
  }
  const kind = type === "INCOME" ? "INCOME" : "EXPENSE";

  const candidateIds = [rawNewTempId?.trim(), rawId?.trim()].filter(
    (id): id is string => Boolean(id)
  );
  for (const candId of candidateIds) {
    const remappedExisting = links.existingCategoryByTempId.get(candId);
    if (remappedExisting && remappedExisting.kind === kind) {
      return {
        category: remappedExisting,
        categoryName: remappedExisting.name,
        newCategoryTempId: null,
      };
    }
    const matchedNew = links.newCategoryByTempId.get(candId);
    if (matchedNew && matchedNew.kind === kind) {
      return {
        category: null,
        categoryName: matchedNew.name,
        newCategoryTempId: matchedNew.tempId,
      };
    }
  }

  if (rawName) {
    const key = `${kind}:${normalizeKey(rawName)}`;
    const existingByKey = links.existingCategoryByKey.get(key);
    if (existingByKey) {
      return {
        category: existingByKey,
        categoryName: existingByKey.name,
        newCategoryTempId: null,
      };
    }
    const exactExisting = findExistingCategoryByKindAndName(
      categories,
      kind,
      rawName
    );
    if (exactExisting) {
      return {
        category: exactExisting,
        categoryName: exactExisting.name,
        newCategoryTempId: null,
      };
    }
    const newByKey = links.newCategoryByKey.get(key);
    if (newByKey) {
      return {
        category: null,
        categoryName: newByKey.name,
        newCategoryTempId: newByKey.tempId,
      };
    }
  }

  return null;
}

function resolveWalletsForDraft(params: {
  links?: ResolvedSetupLinks;
  raw: RawVoiceDraft;
  type: TransactionTypeValue;
  wallets: readonly VoiceWalletContext[];
}): {
  newTargetWalletTempId: string | null;
  newWalletTempId: string | null;
  sourceWallet: VoiceWalletContext | null;
  sourceWalletName: string | null;
  targetWallet: VoiceWalletContext | null;
} {
  const { links, raw, type, wallets } = params;
  if (type === "DEBT") {
    return {
      sourceWallet: null,
      sourceWalletName: null,
      targetWallet: null,
      newWalletTempId: null,
      newTargetWalletTempId: null,
    };
  }

  const linkedSource = resolveWalletLink({
    links,
    rawId: raw.walletId,
    rawName: raw.walletName,
    rawNewTempId: raw.newWalletTempId,
    wallets,
  });

  const matchedSource = linkedSource
    ? linkedSource.wallet
    : matchWalletByIdOrName(wallets, raw.walletId, raw.walletName);
  const newWalletTempId = linkedSource?.newWalletTempId ?? null;
  const sourceWallet = newWalletTempId
    ? null
    : (matchedSource ?? getDefaultWallet(wallets));
  const sourceWalletName = newWalletTempId
    ? (linkedSource?.walletName ?? null)
    : (sourceWallet?.name ?? null);

  if (type !== "TRANSFER") {
    return {
      sourceWallet,
      sourceWalletName,
      targetWallet: null,
      newWalletTempId,
      newTargetWalletTempId: null,
    };
  }

  const linkedTarget = resolveWalletLink({
    links,
    rawId: raw.targetWalletId,
    rawName: raw.targetWalletName,
    rawNewTempId: raw.newTargetWalletTempId,
    wallets,
    excludeWalletId: sourceWallet?.id,
    excludeNewWalletTempId: newWalletTempId,
  });

  let targetWallet = linkedTarget
    ? linkedTarget.wallet
    : matchWalletByIdOrName(
        wallets,
        raw.targetWalletId,
        raw.targetWalletName,
        sourceWallet?.id
      );
  const newTargetWalletTempId = linkedTarget?.newWalletTempId ?? null;
  if (!(targetWallet || newTargetWalletTempId) && sourceWallet) {
    targetWallet = wallets.find((w) => w.id !== sourceWallet.id) ?? null;
  }

  return {
    sourceWallet,
    sourceWalletName,
    targetWallet,
    newWalletTempId,
    newTargetWalletTempId,
  };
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
  referenceDate: string,
  links?: ResolvedSetupLinks
): VoiceDraftTransaction | null {
  const amount = parseIndonesianAmount(raw.amount);
  if (amount === null || amount <= 0) {
    return null;
  }

  const type = normalizeDraftType(raw.type);
  const date = normalizeDraftDate(raw.date, referenceDate);
  const rawDescription = raw.description?.trim().slice(0, 160) ?? "";
  const rawCounterparty = raw.counterpartyName?.trim().slice(0, 80) || null;

  const {
    sourceWallet,
    sourceWalletName,
    targetWallet,
    newWalletTempId,
    newTargetWalletTempId,
  } = resolveWalletsForDraft({
    raw,
    type,
    wallets: context.wallets,
    links,
  });

  const linkedCategory = resolveCategoryLink({
    categories: context.categories,
    links,
    rawId: raw.categoryId,
    rawName: raw.categoryName,
    rawNewTempId: raw.newCategoryTempId,
    type,
  });

  const newCategoryTempId = linkedCategory?.newCategoryTempId ?? null;
  const matchedCategory = newCategoryTempId
    ? null
    : (linkedCategory?.category ??
      matchCategory({
        categories: context.categories,
        categoryId: raw.categoryId,
        categoryName: raw.categoryName,
        description: rawDescription,
        type,
      }));
  const resolvedCategoryName = newCategoryTempId
    ? (linkedCategory?.categoryName ?? null)
    : (matchedCategory?.name ?? null);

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
      categoryName: resolvedCategoryName,
      counterpartyName: splitInfo.counterpartyName,
      splitMode: splitInfo.splitMode,
    });

  const baseReasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      buildDefaultReasoning({
        type,
        walletName: sourceWalletName,
        categoryName: resolvedCategoryName,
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
    walletName: sourceWalletName,
    targetWalletId: targetWallet?.id ?? null,
    newWalletTempId,
    newTargetWalletTempId,
    partnerWalletId: resolvedPartnerWallet.id,
    partnerWalletName: resolvedPartnerWallet.name,
    categoryId: matchedCategory?.id ?? null,
    categoryName: resolvedCategoryName,
    newCategoryTempId,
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

function recordWalletMapEntry<T>(params: {
  byCompact: Map<string, T>;
  byKey: Map<string, T>;
  byTempId: Map<string, T>;
  compact: string;
  nameKey: string;
  tempId?: string;
  value: T;
}): void {
  const { byCompact, byKey, byTempId, compact, nameKey, tempId, value } =
    params;
  if (tempId) {
    byTempId.set(tempId, value);
  }
  if (nameKey) {
    byKey.set(nameKey, value);
  }
  if (compact.length >= 3) {
    byCompact.set(compact, value);
  }
}

function registerWalletDraft(params: {
  contextWallets: readonly VoiceWalletContext[];
  links: ResolvedSetupLinks;
  raw: RawVoiceWalletDraft;
  walletDrafts: VoiceWalletDraft[];
}): void {
  const { contextWallets, links, raw, walletDrafts } = params;
  const name = raw.name?.trim().slice(0, 60) ?? "";
  if (!name) {
    return;
  }
  const rawTempId = raw.tempId?.trim() || "";
  const nameKey = normalizeKey(name);
  const compact = compactKey(name);

  const existing = findExistingWalletByName(contextWallets, name);
  if (existing) {
    recordWalletMapEntry({
      byTempId: links.existingWalletByTempId,
      byKey: links.existingWalletByKey,
      byCompact: links.existingWalletByCompact,
      tempId: rawTempId,
      nameKey,
      compact,
      value: existing,
    });
    return;
  }

  const dupNew =
    links.newWalletByKey.get(nameKey) ??
    (compact.length >= 3 ? links.newWalletByCompact.get(compact) : undefined);
  if (dupNew) {
    if (rawTempId) {
      links.newWalletByTempId.set(rawTempId, dupNew);
    }
    return;
  }

  const visuals = inferWalletDraftVisuals({
    name,
    type: raw.type,
    icon: raw.icon,
    color: raw.color,
    reasoning: raw.reasoning,
  });
  const balance = parseNonNegativeBalance(raw.balance);
  const tempId =
    rawTempId && !links.newWalletByTempId.has(rawTempId)
      ? rawTempId
      : `wallet-new-${walletDrafts.length + 1}-${crypto.randomUUID().slice(0, 8)}`;
  const reasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      `Dompet ${name} baru disiapkan dengan saldo awal Rp ${balance.toLocaleString("id-ID")}.`
  );

  const draft: VoiceWalletDraft = {
    tempId,
    name,
    type: visuals.type,
    balance,
    icon: visuals.icon,
    color: visuals.color,
    reasoning,
  };
  walletDrafts.push(draft);
  links.newWalletByTempId.set(tempId, draft);
  recordWalletMapEntry({
    byTempId: links.newWalletByTempId,
    byKey: links.newWalletByKey,
    byCompact: links.newWalletByCompact,
    tempId: rawTempId,
    nameKey,
    compact,
    value: draft,
  });
}

function registerCategoryDraft(params: {
  categoryDrafts: VoiceCategoryDraft[];
  contextCategories: readonly VoiceCategoryContext[];
  links: ResolvedSetupLinks;
  raw: RawVoiceCategoryDraft;
}): void {
  const { categoryDrafts, contextCategories, links, raw } = params;
  const name = raw.name?.trim().slice(0, 50) ?? "";
  if (!name) {
    return;
  }
  const rawTempId = raw.tempId?.trim() || "";
  const upperKind = raw.kind?.trim().toUpperCase() as
    | "EXPENSE"
    | "INCOME"
    | undefined;
  const kind: "EXPENSE" | "INCOME" =
    upperKind && VALID_CATEGORY_KINDS.has(upperKind) ? upperKind : "EXPENSE";
  const nameKey = normalizeKey(name);
  const compositeKey = `${kind}:${nameKey}`;

  const existing = findExistingCategoryByKindAndName(
    contextCategories,
    kind,
    name
  );
  if (existing) {
    if (rawTempId) {
      links.existingCategoryByTempId.set(rawTempId, existing);
    }
    if (nameKey) {
      links.existingCategoryByKey.set(compositeKey, existing);
    }
    return;
  }

  const dupNew = links.newCategoryByKey.get(compositeKey);
  if (dupNew) {
    if (rawTempId) {
      links.newCategoryByTempId.set(rawTempId, dupNew);
    }
    return;
  }

  const visuals = inferCategoryDraftVisuals({
    name,
    kind,
    icon: raw.icon,
    color: raw.color,
    reasoning: raw.reasoning,
  });
  const tempId =
    rawTempId && !links.newCategoryByTempId.has(rawTempId)
      ? rawTempId
      : `category-new-${categoryDrafts.length + 1}-${crypto.randomUUID().slice(0, 8)}`;
  const kindLabel = kind === "INCOME" ? "pemasukan" : "pengeluaran";
  const reasoning = sanitizeFriendlyCopy(
    raw.reasoning?.trim() ||
      `Kategori ${kindLabel} ${name} baru siap ditambahkan.`
  );

  const draft: VoiceCategoryDraft = {
    tempId,
    name,
    kind,
    icon: visuals.icon,
    color: visuals.color,
    reasoning,
  };
  categoryDrafts.push(draft);
  links.newCategoryByTempId.set(tempId, draft);
  if (rawTempId) {
    links.newCategoryByTempId.set(rawTempId, draft);
  }
  if (nameKey) {
    links.newCategoryByKey.set(compositeKey, draft);
  }
}

/**
 * Normalizes wallet creation drafts, category creation drafts, and transaction
 * drafts together. Deduplicates against existing user wallets and categories
 * (remapping referencing transaction drafts to the real DB IDs) and links new
 * setup drafts via tempId.
 */
export function normalizeVoiceSetupDrafts(params: {
  context: VoiceCategorizationContext;
  rawCategoryDrafts?: readonly RawVoiceCategoryDraft[];
  rawDrafts?: readonly RawVoiceDraft[];
  rawWalletDrafts?: readonly RawVoiceWalletDraft[];
}): {
  categoryDrafts: VoiceCategoryDraft[];
  drafts: VoiceDraftTransaction[];
  walletDrafts: VoiceWalletDraft[];
} {
  const {
    context,
    rawWalletDrafts = [],
    rawCategoryDrafts = [],
    rawDrafts = [],
  } = params;
  const referenceDate = resolveReferenceDate(context.clientDate);

  const links: ResolvedSetupLinks = {
    existingWalletByTempId: new Map(),
    existingWalletByKey: new Map(),
    existingWalletByCompact: new Map(),
    newWalletByTempId: new Map(),
    newWalletByKey: new Map(),
    newWalletByCompact: new Map(),
    existingCategoryByTempId: new Map(),
    existingCategoryByKey: new Map(),
    newCategoryByTempId: new Map(),
    newCategoryByKey: new Map(),
  };

  const walletDrafts: VoiceWalletDraft[] = [];
  for (const raw of rawWalletDrafts) {
    registerWalletDraft({
      contextWallets: context.wallets,
      links,
      raw,
      walletDrafts,
    });
  }

  const categoryDrafts: VoiceCategoryDraft[] = [];
  for (const raw of rawCategoryDrafts) {
    registerCategoryDraft({
      categoryDrafts,
      contextCategories: context.categories,
      links,
      raw,
    });
  }

  const drafts: VoiceDraftTransaction[] = [];
  for (const raw of rawDrafts) {
    const draft = normalizeSingleDraft(
      raw,
      drafts.length,
      context,
      referenceDate,
      links
    );
    if (draft) {
      drafts.push(draft);
    }
  }

  return { walletDrafts, categoryDrafts, drafts };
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

    const partHasSetup =
      SETUP_ACTION_PREFIX_REGEX.test(part) ||
      SETUP_SHORTHAND_CATEGORY_REGEX.test(part) ||
      SETUP_SHORTHAND_WALLET_REGEX.test(part);
    const prevHasSetup =
      SETUP_ACTION_PREFIX_REGEX.test(previous) ||
      SETUP_SHORTHAND_CATEGORY_REGEX.test(previous) ||
      SETUP_SHORTHAND_WALLET_REGEX.test(previous);
    const partHasAmount =
      extractAmountFromClause(stripSplitPatternsForAmountScan(part)) !== null;
    const prevHasAmount =
      extractAmountFromClause(stripSplitPatternsForAmountScan(previous)) !==
      null;

    if ((partHasAmount || partHasSetup) && (prevHasAmount || prevHasSetup)) {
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

function parseSetupWalletClause(clause: string): RawVoiceWalletDraft | null {
  const match =
    SETUP_WALLET_CREATE_REGEX.exec(clause) ??
    SETUP_SHORTHAND_WALLET_REGEX.exec(clause.trim());
  if (!match?.groups?.rest) {
    return null;
  }
  const kindRaw = (match.groups.kind ?? "").toLowerCase();
  const rest = match.groups.rest.trim();
  const rawName = rest
    .replace(SETUP_BALANCE_TAIL_REGEX, "")
    .replace(SETUP_TRAILING_CLAUSE_STOP_REGEX, "")
    .trim()
    .slice(0, 60);
  if (!rawName) {
    return null;
  }
  const balance = extractAmountFromClause(rest) ?? 0;
  let inferredType: VoiceWalletDraftType = "BANK";
  if (kindRaw.includes("wallet")) {
    inferredType = "EWALLET";
  } else if (
    kindRaw.includes("saham") ||
    kindRaw.includes("investasi") ||
    kindRaw.includes("sekuritas")
  ) {
    inferredType = "INVESTMENT";
  }
  const colorMatch = SETUP_COLOR_TAIL_REGEX.exec(rest);
  const colorHint = colorMatch?.groups?.color?.trim() ?? rest;

  return {
    name: rawName,
    type: inferredType,
    balance,
    color: inferPelesirColorFromText(colorHint),
    reasoning:
      balance > 0
        ? `Dompet ${rawName} baru disiapkan dengan saldo awal Rp ${balance.toLocaleString("id-ID")}.`
        : `Dompet ${rawName} baru siap ditambahkan.`,
  };
}

function parseSetupCategoryClause(
  clause: string
): RawVoiceCategoryDraft | null {
  const match =
    SETUP_CATEGORY_CREATE_REGEX.exec(clause) ??
    SETUP_SHORTHAND_CATEGORY_REGEX.exec(clause.trim());
  if (!match?.groups?.rest) {
    return null;
  }
  const rest = match.groups.rest.trim();
  const explicitKind = (
    match.groups.kind ??
    SETUP_CATEGORY_TRAILING_KIND_REGEX.exec(rest)?.groups?.kind ??
    ""
  ).toLowerCase();
  const kind: "EXPENSE" | "INCOME" =
    explicitKind === "pemasukan" || explicitKind === "income"
      ? "INCOME"
      : "EXPENSE";
  const rawName = rest
    .replace(SETUP_COLOR_TAIL_REGEX, "")
    .replace(SETUP_CATEGORY_TRAILING_KIND_REGEX, "")
    .replace(SETUP_TRAILING_CLAUSE_STOP_REGEX, "")
    .trim()
    .slice(0, 50);
  if (!rawName) {
    return null;
  }
  const colorMatch = SETUP_COLOR_TAIL_REGEX.exec(rest);
  const colorHint =
    colorMatch?.groups?.color?.trim() ??
    LEADING_COLOR_WORD_REGEX.exec(rest)?.groups?.color ??
    "";
  const kindLabel = kind === "INCOME" ? "pemasukan" : "pengeluaran";

  return {
    name: rawName,
    kind,
    color: inferPelesirColorFromText(colorHint),
    reasoning: `Kategori ${kindLabel} ${rawName} baru siap ditambahkan.`,
  };
}

function findDraftedWalletInText(
  text: string,
  walletDrafts: readonly RawVoiceWalletDraft[]
): RawVoiceWalletDraft | null {
  const padded = ` ${normalizeKey(text)} `;
  const compact = compactKey(text);
  const sorted = [...walletDrafts]
    .filter((w) => Boolean(w.name?.trim()))
    .sort((a, b) => (b.name?.length ?? 0) - (a.name?.length ?? 0));

  for (const draft of sorted) {
    const name = draft.name?.trim() ?? "";
    const nameNorm = normalizeKey(name);
    const nameCompact = compactKey(name);
    if (
      (nameNorm.length >= 2 && padded.includes(` ${nameNorm} `)) ||
      (nameCompact.length >= 4 && compact.includes(nameCompact))
    ) {
      return draft;
    }
  }
  return null;
}

function findDraftedCategoryInText(
  text: string,
  kind: "EXPENSE" | "INCOME",
  categoryDrafts: readonly RawVoiceCategoryDraft[]
): RawVoiceCategoryDraft | null {
  const padded = ` ${normalizeKey(text)} `;
  const compact = compactKey(text);
  const sorted = [...categoryDrafts]
    .filter(
      (c) =>
        Boolean(c.name?.trim()) &&
        (c.kind?.toUpperCase() === "INCOME" ? "INCOME" : "EXPENSE") === kind
    )
    .sort((a, b) => (b.name?.length ?? 0) - (a.name?.length ?? 0));

  for (const draft of sorted) {
    const name = draft.name?.trim() ?? "";
    const nameNorm = normalizeKey(name);
    const nameCompact = compactKey(name);
    if (
      (nameNorm.length >= 2 && padded.includes(` ${nameNorm} `)) ||
      (nameCompact.length >= 4 && compact.includes(nameCompact))
    ) {
      return draft;
    }
  }
  return null;
}

function linkFallbackTransferWallets(
  rawDraft: RawVoiceDraft,
  clause: string,
  walletDrafts: readonly RawVoiceWalletDraft[]
): void {
  const dariTarget = DARI_PHRASE_REGEX.exec(clause)?.groups?.target;
  if (!rawDraft.walletId && dariTarget) {
    const srcDraft = findDraftedWalletInText(dariTarget, walletDrafts);
    if (srcDraft?.name && srcDraft.tempId) {
      rawDraft.walletName = srcDraft.name;
      rawDraft.newWalletTempId = srcDraft.tempId;
    }
  }

  const keTarget =
    TOPUP_TARGET_REGEX.exec(clause)?.groups?.target ??
    KE_PHRASE_REGEX.exec(clause)?.groups?.target;
  if (!rawDraft.targetWalletId && keTarget) {
    const dstDraft = findDraftedWalletInText(keTarget, walletDrafts);
    if (
      dstDraft?.name &&
      dstDraft.tempId &&
      dstDraft.tempId !== rawDraft.newWalletTempId
    ) {
      rawDraft.targetWalletName = dstDraft.name;
      rawDraft.newTargetWalletTempId = dstDraft.tempId;
    }
  }
}

function linkFallbackDraftWallets(
  rawDraft: RawVoiceDraft,
  clause: string,
  walletDrafts: readonly RawVoiceWalletDraft[]
): void {
  if (rawDraft.type === "DEBT" || walletDrafts.length === 0) {
    return;
  }

  if (rawDraft.type === "TRANSFER") {
    linkFallbackTransferWallets(rawDraft, clause, walletDrafts);
    return;
  }

  if (!rawDraft.walletId) {
    const matchedWallet = findDraftedWalletInText(clause, walletDrafts);
    if (matchedWallet?.name && matchedWallet.tempId) {
      rawDraft.walletName = matchedWallet.name;
      rawDraft.newWalletTempId = matchedWallet.tempId;
    }
  }
}

function linkFallbackDraftToSetupDrafts(
  rawDraft: RawVoiceDraft,
  clause: string,
  walletDrafts: readonly RawVoiceWalletDraft[],
  categoryDrafts: readonly RawVoiceCategoryDraft[]
): void {
  linkFallbackDraftWallets(rawDraft, clause, walletDrafts);

  if (rawDraft.type === "EXPENSE" || rawDraft.type === "INCOME") {
    const matchedCategory = findDraftedCategoryInText(
      clause,
      rawDraft.type,
      categoryDrafts
    );
    if (matchedCategory?.name && matchedCategory.tempId) {
      rawDraft.categoryName = matchedCategory.name;
      rawDraft.newCategoryTempId = matchedCategory.tempId;
    }
  }
}

function buildSetupFallbackSummary(params: {
  categoryCount: number;
  txCount: number;
  walletCount: number;
}): string {
  const parts: string[] = [];
  if (params.walletCount > 0) {
    parts.push(`${params.walletCount} dompet baru`);
  }
  if (params.categoryCount > 0) {
    parts.push(`${params.categoryCount} kategori baru`);
  }
  if (params.txCount > 0) {
    parts.push(`${params.txCount} catatan transaksi`);
  }
  if (parts.length === 0) {
    return "Belum ada nominal transaksi atau permintaan dompet/kategori baru yang terbaca. Coba sebutkan nominalnya, misalnya 25rb.";
  }
  return `Berhasil menyiapkan ${parts.join(", ")}. Cek detailnya dulu sebelum disimpan, ya.`;
}

/**
 * Deterministic Indonesian rule-based fallback parser used when Gemini
 * is unavailable, rate-limited, or unconfigured during offline testing.
 */
export function parseTranscriptFallback(
  transcript: string,
  context: VoiceCategorizationContext
): {
  categoryDrafts: VoiceCategoryDraft[];
  drafts: VoiceDraftTransaction[];
  summary: string;
  walletDrafts: VoiceWalletDraft[];
} {
  const trimmed = transcript.trim();
  if (!trimmed) {
    return {
      drafts: [],
      walletDrafts: [],
      categoryDrafts: [],
      summary: "Catatan masih kosong. Ucapkan atau ketik transaksi kamu dulu.",
    };
  }

  const referenceDate = resolveReferenceDate(context.clientDate);
  const clauses = splitTranscriptIntoClauses(trimmed);
  const txClauses: string[] = [];
  const rawWalletDrafts: RawVoiceWalletDraft[] = [];
  const rawCategoryDrafts: RawVoiceCategoryDraft[] = [];

  for (const clause of clauses) {
    const cleanClause = clause
      .replace(STRIP_LEADING_CONNECTORS_REGEX, "")
      .trim();
    if (
      SETUP_ACTION_PREFIX_REGEX.test(cleanClause) ||
      SETUP_SHORTHAND_CATEGORY_REGEX.test(cleanClause) ||
      SETUP_SHORTHAND_WALLET_REGEX.test(cleanClause)
    ) {
      const catDraft = parseSetupCategoryClause(cleanClause);
      if (catDraft) {
        rawCategoryDrafts.push({
          ...catDraft,
          tempId: `new-cat-${rawCategoryDrafts.length + 1}`,
        });
        continue;
      }
      const walletDraft = parseSetupWalletClause(cleanClause);
      if (walletDraft) {
        rawWalletDrafts.push({
          ...walletDraft,
          tempId: `new-wallet-${rawWalletDrafts.length + 1}`,
        });
        continue;
      }
    }

    txClauses.push(clause);
  }

  const rawDrafts: RawVoiceDraft[] = [];
  for (const txClause of txClauses) {
    const rawDraft = buildFallbackRawDraftFromClause(
      txClause,
      context,
      referenceDate
    );
    if (rawDraft) {
      linkFallbackDraftToSetupDrafts(
        rawDraft,
        txClause,
        rawWalletDrafts,
        rawCategoryDrafts
      );
      rawDrafts.push(rawDraft);
    }
  }

  const { drafts, walletDrafts, categoryDrafts } = normalizeVoiceSetupDrafts({
    context,
    rawDrafts,
    rawWalletDrafts,
    rawCategoryDrafts,
  });

  const summary = buildSetupFallbackSummary({
    walletCount: walletDrafts.length,
    categoryCount: categoryDrafts.length,
    txCount: drafts.length,
  });

  return { drafts, walletDrafts, categoryDrafts, summary };
}

// ============================================================================
// Stage 2: Live Google AI Studio (Gemini Flash) Categorization
// ============================================================================

interface RawGeminiPayload {
  categoryDrafts?: RawVoiceCategoryDraft[];
  drafts?: RawVoiceDraft[];
  extractedText?: string;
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
    const summary =
      typeof record.summary === "string" ? record.summary.trim() : undefined;
    const extractedText =
      typeof record.extractedText === "string"
        ? record.extractedText.trim()
        : undefined;
    return { drafts, walletDrafts, categoryDrafts, summary, extractedText };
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

    const { drafts, walletDrafts, categoryDrafts } = normalizeVoiceSetupDrafts({
      context,
      rawDrafts: payload.drafts ?? [],
      rawWalletDrafts: payload.walletDrafts ?? [],
      rawCategoryDrafts: payload.categoryDrafts ?? [],
    });
    const defaultSummary = buildSetupFallbackSummary({
      walletCount: walletDrafts.length,
      categoryCount: categoryDrafts.length,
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
    };
  } catch {
    return null;
  }
}

/**
 * Categorizes an Indonesian transcript into structured Draft Transaksi AI items
 * (plus optional new wallet and category setup drafts) using the verified
 * `GEMINI_MODEL_CHAIN` on `v1beta` with per-model and total wall-clock
 * timeouts, falling back to the deterministic local parser only when the API
 * key is missing or every model fails/times out.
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

    const drafts = normalizeVoiceDrafts(payload.drafts ?? [], context);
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
