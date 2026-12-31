const WHITESPACE_REGEX = /\s+/gu;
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
const EXPLICIT_EXACT_RUPIAH_REGEX =
  /\b(?<amount>\d+(?:[.,]\d+)?)\s*(?:perak|rupiah)\b/iu;
const FULL_INTEGER_REGEX = /\b(?<amount>\d{4,})\b/gu;
const IMPLICIT_THOUSAND_CANDIDATE_REGEX =
  /\b(?<amount>\d{1,3}(?:[.,]\d{1,2})?)(?=\s*(?:$|[,.;!?)]|\b(?:pakai|pake|nggo|make|lewat|via|di|ke|dari|buat|untuk|sama|dan|terus|trus|lalu|kemarin|wingi|kamari|tadi|barusan|hari|aja|saja|doang|ya|nih|dong|masing)\b))/giu;
const NON_MONETARY_ISO_DATE_REGEX = /\b\d{4}-\d{2}-\d{2}\b/gu;
const NON_MONETARY_SLASH_DATE_REGEX =
  /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/gu;
const NON_MONETARY_TGL_REGEX = /\b(?:tgl|tanggal)\s+\d{1,2}\b/giu;
const NON_MONETARY_RELATIVE_DAYS_REGEX =
  /\b\d+\s+(?:hari|minggu|bulan|tahun)\s+(?:lalu|yang\s+lalu)\b/giu;
const NON_MONETARY_TIME_REGEX =
  /\b(?:jam|pukul)\s+\d{1,2}(?:[.:]\d{2})?\b|\b\d{1,2}:\d{2}\b/giu;
const NON_MONETARY_PERCENT_REGEX = /\b\d{1,3}%/gu;
const NON_MONETARY_RATIO_REGEX = /\b\d{1,2}\s*[/-]\s*\d{1,2}\b/gu;
const IMPLICIT_SHORTHAND_TOKEN_REGEX = /^\d{1,3}(?:[.,]\d{1,2})?$/u;
const WORD_AMOUNT_REGEX =
  /\b(?<words>(?:se(?:ratus|ribu|wu|juta|puluh|belas)|sa(?:ratus|rebu|juta|puluah)|satus|sak\s+yut[oa]|satu|dua|duo|rong|tiga|tigo|tilu|telu|telung|empat|opat|papat|patang|lima|limang|limolas|rolas|telulas|patbelas|sewelas|enam|genep|tujuh|pitung|delapan|wolung|sembilan|sangang|sepuluh|sebelas|selawe|slawi|seket|sewidak|suwidak)(?:\s+(?:belas|welas|puluh|puluah|pulo|ratus|ratuih|ribu|rebu|rebi|rewu|ewu|juta|juto|yuto|yuta|satu|dua|duo|rong|tiga|tigo|tilu|telu|telung|empat|opat|papat|patang|lima|limang|enam|genep|tujuh|pitung|delapan|wolung|sembilan|sangang|se(?:ratus|ribu|wu|juta|puluh|belas)))*)\b/giu;

export const INDONESIAN_NUMBER_WORDS: Readonly<Record<string, number>> = {
  se: 1,
  sa: 1,
  sak: 1,
  satu: 1,
  dua: 2,
  duo: 2,
  rong: 2,
  tiga: 3,
  tigo: 3,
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
  sapuluah: 10,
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

/** "seratus dua puluh tujuh ribu": 100 selesai di `group`, 2 menunggu "puluh" di `unit`. */
interface WordAccumulator {
  group: number;
  total: number;
  unit: number;
}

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

function applyIndonesianNumberToken(
  acc: WordAccumulator,
  token: string
): boolean {
  if (token === "belas" || token === "welas") {
    acc.unit += 10;
    return true;
  }
  const majorScale = MAJOR_SCALE_WORDS[token];
  if (majorScale !== undefined) {
    acc.total += (acc.group + acc.unit || 1) * majorScale;
    acc.group = 0;
    acc.unit = 0;
    return true;
  }
  const minorScale = SCALE_WORD_MULTIPLIERS[token];
  if (minorScale !== undefined) {
    acc.group += (acc.unit || 1) * minorScale;
    acc.unit = 0;
    return true;
  }
  const fixed = FIXED_WORD_VALUES[token];
  if (fixed !== undefined) {
    acc[fixed >= 100 ? "group" : "unit"] += fixed;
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

  const acc: WordAccumulator = { total: 0, group: 0, unit: 0 };
  for (const token of tokens) {
    if (!applyIndonesianNumberToken(acc, token)) {
      return null;
    }
  }

  const result = acc.total + acc.group + acc.unit;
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
    const slangLower = rawSlang?.toLowerCase() ?? "";
    const base = SLANG_VALUES[slangLower];
    if (base) {
      const count = parseMultiplierWord(countToken);
      const trailingUnit = rawUnit?.toLowerCase();
      const unitScale =
        trailingUnit && base < 1000 ? (UNIT_MULTIPLIERS[trailingUnit] ?? 1) : 1;
      const regionalUnitScale =
        trailingUnit &&
        (slangLower === "selawe" ||
          slangLower === "slawi" ||
          slangLower === "seket" ||
          slangLower === "sewidak" ||
          slangLower === "suwidak")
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

function stripNonMonetaryNumbers(clause: string): string {
  return clause
    .replace(NON_MONETARY_ISO_DATE_REGEX, " ")
    .replace(NON_MONETARY_SLASH_DATE_REGEX, " ")
    .replace(NON_MONETARY_TGL_REGEX, " ")
    .replace(NON_MONETARY_RELATIVE_DAYS_REGEX, " ")
    .replace(NON_MONETARY_TIME_REGEX, " ")
    .replace(NON_MONETARY_PERCENT_REGEX, " ")
    .replace(NON_MONETARY_RATIO_REGEX, " ");
}

function extractImplicitThousandAmount(sanitized: string): number | null {
  IMPLICIT_THOUSAND_CANDIDATE_REGEX.lastIndex = 0;
  let lastRaw: string | null = null;
  let match = IMPLICIT_THOUSAND_CANDIDATE_REGEX.exec(sanitized);
  while (match !== null) {
    if (match.groups?.amount) {
      lastRaw = match.groups.amount;
    }
    match = IMPLICIT_THOUSAND_CANDIDATE_REGEX.exec(sanitized);
  }
  if (!lastRaw) {
    return null;
  }
  const value = parseDecimalNumber(lastRaw);
  if (value === null || value <= 0 || value >= 1000) {
    return null;
  }
  return toPositiveSafeInt(Math.round(value * 1000));
}

/**
 * Parses a split-bill or per-person amount token where bare 1-999 integers
 * follow Indonesian casual shorthand ("50" -> 50.000, "60" -> 60.000) while
 * explicit units ("50rb", "50.000", "Rp 500", "gopek") stay exact.
 */
export function parseShorthandOrExplicitAmount(
  raw: string | null | undefined
): number | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (IMPLICIT_SHORTHAND_TOKEN_REGEX.test(trimmed)) {
    const val = parseDecimalNumber(trimmed);
    if (val !== null && val > 0 && val < 1000) {
      return toPositiveSafeInt(Math.round(val * 1000));
    }
  }
  return parseIndonesianAmount(trimmed);
}

/**
 * Extracts the primary monetary amount embedded in a free-form Indonesian clause.
 * Handles explicit units ("25rb", "1,5jt"), slang ("gopek", "goceng"), formatted
 * Rupiah ("Rp 500", "25.000"), explicit small units ("370 perak"), full integers
 * (>= 1000), and casual Indonesian implicit-thousands shorthand ("370" -> 370.000,
 * "25" -> 25.000, "12,5" -> 12.500) while ignoring dates, times, and quantities.
 */
export function extractAmountFromClause(clause: string): number | null {
  const sanitized = stripNonMonetaryNumbers(clause);

  const exactSmallMatch = EXPLICIT_EXACT_RUPIAH_REGEX.exec(sanitized);
  if (exactSmallMatch?.groups?.amount) {
    const parsed = parseDecimalNumber(exactSmallMatch.groups.amount);
    if (parsed !== null && parsed > 0) {
      return toPositiveSafeInt(parsed);
    }
  }

  const directStructured =
    parseSlangAmountText(sanitized) ?? parseCompoundNumericAmount(sanitized);
  if (directStructured !== null && directStructured > 0) {
    return directStructured;
  }

  FORMATTED_IDR_REGEX.lastIndex = 0;
  const formattedMatch = FORMATTED_IDR_REGEX.exec(sanitized);
  if (formattedMatch?.groups?.amount) {
    const parsed = parseIndonesianAmount(formattedMatch.groups.amount);
    if (parsed !== null) {
      return parsed;
    }
  }

  PLAIN_THOUSAND_REGEX.lastIndex = 0;
  const plainThousand = PLAIN_THOUSAND_REGEX.exec(sanitized);
  if (plainThousand?.groups?.amount) {
    const parsed = parseIndonesianAmount(plainThousand.groups.amount);
    if (parsed !== null) {
      return parsed;
    }
  }

  WORD_AMOUNT_REGEX.lastIndex = 0;
  let wordMatch = WORD_AMOUNT_REGEX.exec(sanitized);
  while (wordMatch !== null) {
    const parsed = parseIndonesianNumberWords(wordMatch.groups?.words ?? "");
    if (parsed !== null && parsed >= 500) {
      return parsed;
    }
    wordMatch = WORD_AMOUNT_REGEX.exec(sanitized);
  }

  FULL_INTEGER_REGEX.lastIndex = 0;
  const fullIntegerMatch = FULL_INTEGER_REGEX.exec(sanitized);
  if (fullIntegerMatch?.groups?.amount) {
    return toPositiveSafeInt(Number(fullIntegerMatch.groups.amount));
  }

  return extractImplicitThousandAmount(sanitized);
}

/**
 * Parses a non-negative wallet balance string/number, defaulting to 0.
 */
export function parseNonNegativeBalance(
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
