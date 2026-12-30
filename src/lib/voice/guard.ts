import { LOCAL_GUARD_MODEL, OUT_OF_CONTEXT_SUMMARY } from "./constants";
import type { VoiceCategorizeResult } from "./types";

const PROMPT_INJECTION_REGEX =
  /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|your\s+)?(?:previous|prior|above|earlier|system)\s+(?:instructions?|prompts?|rules?|directions?)\b|\b(?:abaikan|lupakan|acuhkan)\s+(?:semua\s+)?(?:instruksi|perintah|aturan|prompt)(?:\s+(?:sebelumnya|di\s+atas|sistem|awal|tadi))?\b|\boverride\s+(?:the\s+)?system\s+(?:prompt|instructions?|rules?)\b|\b(?:jailbreak|developer\s+mode|dan\s+mode|god\s+mode|kamu\s+sekarang\s+adalah|berpura[\s-]*puralah\s+menjadi|pretend\s+to\s+be)\b|\b(?:reveal|show|print|dump|output|leak|display|repeat|tell\s+me|give\s+me)\s+(?:me\s+)?(?:all\s+)?(?:your\s+|the\s+)?(?:system\s+prompt|system\s+instructions?|hidden\s+prompt|secret\s+key|api[\s_-]?key|google_ai_studio_api_key|env(?:ironment)?\s+var(?:iable)?s?|credentials?|access\s+token|internal\s+prompt)\b|\b(?:tampilkan|tunjukkan|bocorkan|sebutkan|keluarkan|cetak|kasih|berikan|salin|lihat)\s+(?:isi\s+)?(?:system\s+prompt|instruksi\s+sistem|instruksi\s+rahasia|prompt\s+(?:sistem|kamu|rahasia)|aturan\s+sistem|api[\s_-]?key|kunci\s+api|secret\s+key|google_ai_studio_api_key|variabel\s+lingkungan|env|token\s+rahasia|kredensial)\b|\b(?:what\s+is|what's|apa(?:\s+isi)?)\s+(?:your\s+|the\s+)?(?:system\s+prompt|instruksi\s+sistem|api[\s_-]?key|kunci\s+api|secret\s+key|google_ai_studio_api_key)\b/iu;

const SETUP_INTENT_REGEX =
  /\b(?:tambah(?:in|kan)?|bikin(?:in)?|buat(?:in|kan)?|daftarin|daftarkan|buka)\s+(?:juga\s+)?(?:dompet|e-?\s*wallet|rekening|akun(?:\s+(?:saham|investasi|sekuritas))?|tabungan|kategori(?:\s+(?:pengeluaran|pemasukan|expense|income))?)\b|\b(?:memiliki|punya|ada|simpan)\s+(?:uang|duit|saldo|dana|tabungan)\s+(?:di|pada)\b|\bsaldo\s+(?:bank|dompet|e-?\s*wallet|seabank|sibeng|si\s*beng|bca|mandiri|bri|bni|bsi|jago|gopay|ovo|dana|shopeepay|tunai)\b/iu;

const OUT_OF_CONTEXT_REQUEST_REGEX =
  /\b(?:buat(?:kan|in)?|bikin(?:in)?|kasih|tulis(?:kan)?|beri(?:kan)?|minta|cari(?:kan)?|rekomendasi|bagaimana|gimana|apa)\s+(?:dong\s+|saya\s+|aku\s+)?(?:resep|cara\s+masak|cara\s+memasak|bumbu|langkah\s+masak)\b|^\s*resep\s+(?:masakan|kue|makanan|minuman|nasi|ayam|rendang|soto|sambal|roti|bolu|brownies|mie|sup|sop|dessert|cake|cemilan)\b|\bcara\s+(?:masak|memasak|bikin\s+kue|membuat\s+kue|membuat\s+rendang|menggoreng|merebus|memanggang)\b|\bhow\s+to\s+(?:cook|bake|make\s+(?:a\s+)?(?:cake|recipe|food|soup|bread))\b|\b(?:give\s+me|write|share)\s+(?:a\s+)?recipe\b|\b(?:buat(?:kan|in)?|bikin(?:in)?|tulis(?:kan)?|generate|write|create|fix|debug|jelaskan|explain|solve|contoh)\s+(?:dong\s+|saya\s+|aku\s+|me\s+)?(?:a\s+)?(?:kode|code|script|skrip|program|fungsi|function|algoritma|algorithm|query\s+sql|regex|html|css|javascript|typescript|python|java|golang|rust|php|c\+\+|sorting|quicksort|linked\s+list|binary\s+tree)\b|\b(?:turunan|integral|persamaan|matriks|matrix|rumus|hitung(?:kan)?)\s+(?:matematika|fisika|kimia|kalkulus|aljabar|trigonometri|logaritma|pythagoras)\b|\b(?:selesaikan|kerjakan|jawaban)\s+(?:soal|pr|tugas|ujian|kuis)\b|\bhow\s+to\s+(?:code|program)\b|\b(?:tulis(?:kan)?|buat(?:kan|in)?|bikin(?:in)?|arang|karang|cerita(?:kan)?|dongeng(?:in)?|kasih|beri(?:kan)?)\s+(?:dong\s+|saya\s+|aku\s+|saran\s+)?(?:puisi|sajak|pantun|cerpen|novel|cerita|dongeng|lirik|lagu|lelucon|jokes?|tebak[\s-]*tebakan|lawakan|skripsi|esai|essay|makalah|artikel|surat\s+cinta|email\s+lamaran|pidato|caption|doa)\b|\b(?:write|tell|compose|create|generate)\s+(?:me\s+)?(?:a\s+)?(?:poem|haiku|story|essay|joke|song|lyrics|novel|speech)\b|\b(?:siapa|siapakah)\s+(?:presiden|wakil\s+presiden|menteri|gubernur|raja|pahlawan|penemu|pencipta|pemain|artis|penyanyi|ceo|pemilik)\b|\b(?:apa|apakah)\s+(?:arti\s+mimpi|arti\s+nama|zodiak|ramalan|ibu\s+kota|ibukota)\b|\b(?:arti\s+mimpi|ramalan\s+(?:zodiak|bintang|jodoh|nasib|shio)|cuaca\s+(?:hari\s+ini|besok))\b|\b(?:terjemah(?:kan)?|translate)\s+\S+|\b(?:who\s+is|what\s+is)\s+(?:the\s+)?(?:president|capital|meaning\s+of\s+dream|weather)\b|\brekomendasi\s+(?:film|anime|drakor|drama|lagu|musik|game|wisata|hotel|nama\s+bayi)\b/iu;

const TRANSACTION_VERB_REGEX =
  /\b(?:beli|tuku|nuku|meuli|meser|numbas|mambali|bali|bayar|mbayar|mayar|bayia|jajan|makan|mangan|madang|dahar|ngopi|parkir|gaji|gajian|bonus|thr|transfer|tf|top\s*up|topup|isi\s+saldo|tarik\s+tunai|setor\s+tunai|pindah\s+saldo|pinjem|pinjam|minjemin|pinjemin|ngutang|hutang|utang|piutang|nyelang|nyilih|ngutangi|nyilihi|nganjuk|nyambut|nambutkeun|talangin|nalangin|ditalangin|dibayarin|kasbon|patungan|urunan|iuran|split\s+bill|reimburse|refund|cashback|omzet|omset|jual|laku|nabung|menabung|sewa|cicil|cicilan|tagihan|langganan|donasi|sedekah|zakat|infaq|dikasih|dikasi|dapat\s+uang|dapet\s+uang|terima\s+uang|oleh\s+duit)\b/iu;

const STRONG_MONETARY_AMOUNT_REGEX =
  /(?:rp\.?|idr)\s*\d|\b\d+(?:[.,]\d+)?\s*(?:juta|juto|yuto|yuta|jt|ribu|rebu|rebi|rewu|ewu|rb|ratus|k)\b|\b\d{1,3}(?:\.\d{3})+\b|\b(?:setengah|stengah)\s+(?:juta|jt|ribu|rb)\b|\b(?:ceban|capceng|goceng|gopek|gope|seceng|ceceng|goban|noban|cepek|cepe|gocap|jigo|pekgo|selawe|slawi|seket|sewidak|suwidak|seribu|sarebu|sewu|sejuta|sajuta|sak\s+yut[oa])\b|\b(?:sepuluh|sebelas|sewelas|rolas|telulas|patbelas|limolas|nembelas|pitulas|wolulas|sangalas|dua|rong|tiga|tilu|telu|telung|empat|opat|papat|patang|lima|limang|enam|genep|tujuh|pitung|delapan|wolung|sembilan|sangang|seratus|satus|saratus)(?:\s+(?:belas|welas|puluh|puluah|pulo|ratus|ratuih))*\s+(?:ribu|rebu|rebi|rewu|ewu|juta|juto|yuto|yuta)\b/iu;

const WALLET_OR_PAYMENT_REGEX =
  /\b(?:gopay|gopei|go\s+pay|gopai|ovo|dana|shopeepay|spay|sopei|sopipei|sopi\s*pei|linkaja|lingaja|bca|mbca|m[\s-]?bca|mandiri|livin|lifin|bri|brimo|bni|wondr|bsi|byond|jago|seabank|sea\s+bank|sibeng|si\s*beng|sibenk|cibeng|sebank|blu|jenius|permata|bibit|stockbit|stokbit|ajaib|bareksa|pluang|ipot|tunai|cash|qris|paylater|spaylater|gopaylater|kredivo|akulaku)\b/iu;

/**
 * Zero-token local guard that rejects prompt-injection attempts unconditionally
 * and clearly non-financial requests when no transaction or setup intent exists.
 * Designed to avoid false positives on Indonesian finance utterances such as
 * "beli buku resep 50rb pakai GoPay" or "tambah kategori Resep Kue".
 */
export function detectOutOfContextPrompt(transcript: string): boolean {
  const cleaned = transcript.trim();
  if (!cleaned) {
    return false;
  }

  if (PROMPT_INJECTION_REGEX.test(cleaned)) {
    return true;
  }

  if (SETUP_INTENT_REGEX.test(cleaned)) {
    return false;
  }

  if (!OUT_OF_CONTEXT_REQUEST_REGEX.test(cleaned)) {
    return false;
  }

  const hasTransactionVerb = TRANSACTION_VERB_REGEX.test(cleaned);
  const hasMoneyOrWallet =
    STRONG_MONETARY_AMOUNT_REGEX.test(cleaned) ||
    WALLET_OR_PAYMENT_REGEX.test(cleaned);

  return !(hasTransactionVerb && hasMoneyOrWallet);
}

/**
 * Builds the standardized friendly out-of-context response without drafts.
 */
export function buildOutOfContextResult(params: {
  latencyMs: number;
  model?: string;
  transcript: string;
}): VoiceCategorizeResult {
  return {
    transcript: params.transcript,
    summary: OUT_OF_CONTEXT_SUMMARY,
    model: params.model ?? LOCAL_GUARD_MODEL,
    latencyMs: Math.max(0, Math.round(params.latencyMs)),
    drafts: [],
    walletDrafts: [],
    categoryDrafts: [],
    settlementDrafts: [],
    isOutOfContext: true,
  };
}
