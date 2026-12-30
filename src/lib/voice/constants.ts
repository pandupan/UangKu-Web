import type { SplitModeValue, TransactionTypeValue } from "../accounting";
import type { VoiceWalletDraftType } from "./types";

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

export const ALLOWED_RECEIPT_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
]);

export const RECEIPT_EXTENSION_TO_MIME: Readonly<Record<string, string>> = {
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

export const WHISPER_FINANCE_INITIAL_PROMPT =
  "SeaBank, BCA, Mandiri, Livin, BRI, BRImo, BNI, Wondr, BSI, Byond, CIMB Niaga, Bank Jago, blu, Jenius, Permata, GoPay, OVO, DANA, ShopeePay, LinkAja, Bibit, Stockbit, Ajaib, Bareksa, Pluang, IPOT, QRIS, Tunai, Rupiah, ribu, juta, hutang, piutang, patungan.";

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
export const LOCAL_GUARD_MODEL = "local-guard" as const;

export const OUT_OF_CONTEXT_SUMMARY =
  "Maaf, Catat Suara UangKU khusus untuk mencatat transaksi, dompet, atau kategori keuangan. Coba sebut misalnya 'Beli kopi 25rb pakai GoPay' atau 'Tambah dompet SeaBank saldo 500rb'.";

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

export const ALLOWED_AUDIO_EXTENSIONS = new Set([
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

export const VALID_TRANSACTION_TYPES = new Set<TransactionTypeValue>([
  "INCOME",
  "EXPENSE",
  "TRANSFER",
  "DEBT",
  "RECEIVABLE",
]);

export const VALID_SPLIT_MODES = new Set<SplitModeValue>([
  "NONE",
  "EQUAL",
  "CUSTOM",
  "EACH_PAYS",
]);

export const VALID_WALLET_DRAFT_TYPES = new Set<VoiceWalletDraftType>([
  "CASH",
  "BANK",
  "EWALLET",
  "INVESTMENT",
]);

export const VALID_CATEGORY_KINDS = new Set<"EXPENSE" | "INCOME">([
  "EXPENSE",
  "INCOME",
]);
