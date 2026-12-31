import type { SplitModeValue, TransactionTypeValue } from "../accounting";
import { calculatePatunganSplit } from "../accounting";
import {
  extractAmountFromClause,
  INDONESIAN_NUMBER_WORDS,
  parseShorthandOrExplicitAmount,
} from "./amounts";
import { OUT_OF_CONTEXT_SUMMARY } from "./constants";
import { resolveReferenceDate, shiftIsoDate } from "./dates";
import {
  buildSetupFallbackSummary,
  DARI_PHRASE_REGEX,
  isOwnershipWalletClause,
  isSetupClause,
  KE_PHRASE_REGEX,
  linkFallbackDraftToSetupDrafts,
  parseOwnershipWalletClause,
  parseSetupCategoryClause,
  parseSetupWalletClause,
  TOPUP_TARGET_REGEX,
} from "./fallback-setup";
import { detectOutOfContextPrompt } from "./guard";
import {
  findWalletMentionedInText,
  matchWalletByIdOrName,
  normalizeKey,
} from "./matching";
import { normalizeVoiceSetupDrafts } from "./normalize";
import { isDebtRepaymentClause, parseRepaymentClause } from "./settlements";
import { normalizeIndonesianFinanceTranscript } from "./stt";
import type {
  RawVoiceCategoryDraft,
  RawVoiceDraft,
  RawVoiceSettlementDraft,
  RawVoiceWalletDraft,
  VoiceCategorizationContext,
  VoiceCategoryDraft,
  VoiceDraftTransaction,
  VoiceSettlementDraft,
  VoiceWalletContext,
  VoiceWalletDraft,
} from "./types";

const CLAUSE_SPLIT_REGEX =
  /(?:[;\n]+|\s*,\s*(?:terus|trus|lalu|habis itu|abis itu|kemudian|selain itu|sama|dan|juga)\s+|(?<!\b(?:hari|minggu|bulan|yang))\s+(?:terus|trus|lalu|habis itu|abis itu|kemudian|selain itu)\s+|\s*,\s+|\s+(?:sama|dan|karo|jeung)\s+)/iu;
const STRIP_LEADING_CONNECTORS_REGEX =
  /^(?:tadi|barusan|terus|trus|lalu|habis itu|abis itu|kemudian|selain itu|sama|dan|karo|jeung|juga|oh iya|eh)\s+/iu;

const EQUAL_SPLIT_REGEX =
  /\b(?:50\s*[/-]\s*50|50\s+50|fifty\s+fifty|(?:di)?bagi\s+(?:dua|2|rata)|patungan\s+rata)\b/iu;
const PATUNGAN_KEYWORD_REGEX =
  /\b(?:patungan|patung|urunan|iuran|split(?:\s+bill)?|(?:di)?bagi\s+(?:dua|2|rata)|50\s*[/-]\s*50|50\s+50)\b/iu;
const EACH_PAYS_KEYWORD_REGEX =
  /\b(?:masing[\s-]*masing|bayar\s+sendiri[\s-]*sendiri|sendiri[\s-]*sendiri|d?hewe[\s-]*d?hewe|dewe[\s-]*dewe|sorangan[\s-]*sorangan|potong\s+dompet\s+berdua|potong\s+berdua|dompet\s+masing[\s-]*masing)\b/iu;
const EACH_PAYS_PER_PERSON_AFTER_REGEX =
  /\b(?:masing[\s-]*masing|d?hewe[\s-]*d?hewe|dewe[\s-]*dewe|sorangan[\s-]*sorangan|per\s+orang|tiap\s+orang)\s+(?:bayar\s+|keluar\s+)?(?<eachAmount>(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rebu|ewu|rb|k)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|\d{1,3}(?:[.,]\d{1,2})?(?=\s*(?:$|[,.;!?)]|\b(?:pakai|pake|nggo|make|lewat|via|di|ke|dari|buat|untuk|sama|dan|terus|trus|lalu)\b))|(?:ceban|goceng|goban|gocap|noban|jigo|selawe|seket|lima\s+puluh\s+ribu|seket\s+ewu)\b)/iu;
const EACH_PAYS_PER_PERSON_BEFORE_REGEX =
  /(?<eachAmount>(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rebu|ewu|rb|k)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|\d{1,3}(?:[.,]\d{1,2})?|(?:ceban|goceng|goban|gocap|noban|jigo|selawe|seket|lima\s+puluh\s+ribu|seket\s+ewu)\b)\s+(?:masing[\s-]*masing|d?hewe[\s-]*d?hewe|dewe[\s-]*dewe|sorangan[\s-]*sorangan)\b/iu;
const COUPLE_KEYWORD_REGEX =
  /\b(?:pasangan|pacar|istri|suami|berdua|bareng pasangan|jeung pasangan|karo pasangan|ruang pasangan|dompet bersama)\b/iu;
const PERCENT_SPLIT_REGEX =
  /(?<left>\d{1,2})\s*%?\s*(?:[/-]|\s+)\s*(?<right>\d{1,2})\s*%/iu;
const RATIO_SPLIT_REGEX =
  /(?:patungan|split)\s+(?<left>\d{1,2})\s*[/-]\s*(?<right>\d{1,2})\b/iu;
const CUSTOM_NAMED_SPLIT_REGEX =
  /(?:aku|saya|gue|gua|gw)\s+(?<payer>\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)?|\d{1,3}(?:\.\d{3})+)\s*(?:,|dan|sama)?\s*(?:dia|pasangan|pacar|istri|suami|[a-z]+)\s+(?<partner>\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb|k)?|\d{1,3}(?:\.\d{3})+)/iu;

const TODAY_REGEX = /\b(?:tadi|barusan|hari\s+ini|sekarang|saiki)\b/iu;
const DAY_OF_MONTH_REGEX = /\b(?:tgl|tanggal)\s+(?<day>\d{1,2})\b/iu;
const DAYS_AGO_REGEX =
  /\b(?<count>\d+|dua|tiga|empat|lima|enam)\s+hari\s+(?:lalu|yang\s+lalu)\b/iu;
const KEMARIN_LUSA_REGEX =
  /\b(?:kemarin\s+lusa|dhewingi|dewingi|winginane|mangkukna)\b/iu;
const KEMARIN_REGEX = /\b(?:kemarin|semalem|semalam|wingi|kamari)\b/iu;

const TRANSFER_KEYWORD_REGEX =
  /\b(?:transfer|tf|nabung|menabung|pindah\s+saldo|pindahin|top\s*up|topup|isi\s+saldo|tarik\s+tunai|ambil\s+tunai|cash\s*out|pull\s*cash|setor\s+tunai)\b/iu;
const TOPUP_KEYWORD_REGEX = /\b(?:top\s*up|topup|isi\s+saldo)\b/iu;
const TARIK_TUNAI_REGEX =
  /\b(?:tarik|ambil)\s+tunai\b|\b(?:cash\s*out|pull\s*cash)\b/iu;
const SETOR_TUNAI_REGEX = /\bsetor\s+tunai\b/iu;

const INCOME_KEYWORD_REGEX =
  /\b(?:gaji|gajian|bonus|thr|hadiah|pemasukan|dap[ae]t\s+(?:uang|duit|transferan|pro[jy]e[ck]t?|proyek|orderan|job)|oleh\s+duit|terima\s+uang|dikasih|dikasi|refund|cashback|reimburse|komisi|freelance|insentif|dividen|honor|omzet|laku)\b/iu;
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

    const partHasSetup = isSetupClause(part);
    const prevHasSetup = isSetupClause(previous);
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

/** Tanggal terakhir dengan angka itu yang sudah lewat, misalnya "tanggal 15". */
function latestDayOfMonth(referenceDate: string, day: number): string {
  for (let back = 0; back <= 62; back += 1) {
    const date = shiftIsoDate(referenceDate, -back);
    if (Number(date.slice(8)) === day) {
      return date;
    }
  }
  return referenceDate;
}

function resolveDateFromClause(
  clause: string,
  referenceDate: string
): string | null {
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
  const day = Number(DAY_OF_MONTH_REGEX.exec(clause)?.groups?.day);
  if (day >= 1 && day <= 31) {
    return latestDayOfMonth(referenceDate, day);
  }
  return TODAY_REGEX.test(clause) ? referenceDate : null;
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
    const payer = parseShorthandOrExplicitAmount(namedCustom.groups.payer);
    const partner = parseShorthandOrExplicitAmount(namedCustom.groups.partner);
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
    const payer = parseShorthandOrExplicitAmount(namedCustom.groups.payer);
    const partner = parseShorthandOrExplicitAmount(namedCustom.groups.partner);
    if (payer !== null && partner !== null) {
      return {
        amount: payer + partner,
        payerShareAmount: payer,
        partnerShareAmount: partner,
      };
    }
  }

  if (perPersonMatch?.groups?.eachAmount) {
    const eachVal = parseShorthandOrExplicitAmount(
      perPersonMatch.groups.eachAmount
    );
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
  date: string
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

function recordOwnershipResult(params: {
  cleanClause: string;
  context: VoiceCategorizationContext;
  existingWalletNotices: string[];
  prevWasOwnership: boolean;
  rawWalletDrafts: RawVoiceWalletDraft[];
}): boolean {
  const {
    cleanClause,
    context,
    existingWalletNotices,
    prevWasOwnership,
    rawWalletDrafts,
  } = params;
  const shouldCheck = isOwnershipWalletClause(cleanClause) || prevWasOwnership;
  const ownership = shouldCheck
    ? parseOwnershipWalletClause(cleanClause, context.wallets, {
        allowBareLocation: prevWasOwnership,
      })
    : null;
  if (!ownership) {
    return false;
  }
  if (ownership.rawWalletDraft) {
    rawWalletDrafts.push({
      ...ownership.rawWalletDraft,
      tempId: `new-wallet-${rawWalletDrafts.length + 1}`,
    });
  } else if (ownership.existingWallet) {
    const balText = ownership.requestedBalance
      ? ` Rp ${ownership.requestedBalance.toLocaleString("id-ID")}`
      : "";
    existingWalletNotices.push(
      `Dompet ${ownership.existingWallet.name} sudah terdaftar. Ubah saldonya${balText ? ` ke${balText}` : ""} langsung di halaman Dompet.`
    );
  }
  return true;
}

function classifyFallbackClause(params: {
  cleanClause: string;
  context: VoiceCategorizationContext;
  prevWasOwnership: boolean;
  rawCategoryDrafts: RawVoiceCategoryDraft[];
  rawSettlementDrafts: RawVoiceSettlementDraft[];
  rawWalletDrafts: RawVoiceWalletDraft[];
  existingWalletNotices: string[];
}): { handled: boolean; isOwnership: boolean } {
  const {
    cleanClause,
    context,
    prevWasOwnership,
    rawCategoryDrafts,
    rawSettlementDrafts,
    rawWalletDrafts,
    existingWalletNotices,
  } = params;

  if (isDebtRepaymentClause(cleanClause)) {
    const settlement = parseRepaymentClause(cleanClause, context);
    if (settlement) {
      rawSettlementDrafts.push({
        ...settlement,
        tempId: `settle-${rawSettlementDrafts.length + 1}`,
      });
      return { handled: true, isOwnership: false };
    }
  }

  if (isSetupClause(cleanClause)) {
    const catDraft = parseSetupCategoryClause(cleanClause);
    if (catDraft) {
      rawCategoryDrafts.push({
        ...catDraft,
        tempId: `new-cat-${rawCategoryDrafts.length + 1}`,
      });
      return { handled: true, isOwnership: false };
    }
    const walletDraft = parseSetupWalletClause(cleanClause);
    if (walletDraft) {
      rawWalletDrafts.push({
        ...walletDraft,
        tempId: `new-wallet-${rawWalletDrafts.length + 1}`,
      });
      return { handled: true, isOwnership: false };
    }
  }

  if (
    recordOwnershipResult({
      cleanClause,
      context,
      prevWasOwnership,
      rawWalletDrafts,
      existingWalletNotices,
    })
  ) {
    return { handled: true, isOwnership: true };
  }

  return { handled: false, isOwnership: false };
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
  isOutOfContext?: boolean;
  settlementDrafts: VoiceSettlementDraft[];
  summary: string;
  walletDrafts: VoiceWalletDraft[];
} {
  const trimmed = transcript.trim();
  if (!trimmed) {
    return {
      drafts: [],
      walletDrafts: [],
      categoryDrafts: [],
      settlementDrafts: [],
      summary: "Catatan masih kosong. Ucapkan atau ketik transaksi kamu dulu.",
    };
  }

  if (detectOutOfContextPrompt(trimmed)) {
    return {
      drafts: [],
      walletDrafts: [],
      categoryDrafts: [],
      settlementDrafts: [],
      summary: OUT_OF_CONTEXT_SUMMARY,
      isOutOfContext: true,
    };
  }

  const normalizedTranscript = normalizeIndonesianFinanceTranscript(trimmed);
  const referenceDate = resolveReferenceDate(context.clientDate);
  const clauses = splitTranscriptIntoClauses(normalizedTranscript);
  const txClauses: string[] = [];
  const rawWalletDrafts: RawVoiceWalletDraft[] = [];
  const rawCategoryDrafts: RawVoiceCategoryDraft[] = [];
  const rawSettlementDrafts: RawVoiceSettlementDraft[] = [];
  const existingWalletNotices: string[] = [];
  let prevWasOwnership = false;

  for (const clause of clauses) {
    const cleanClause = clause
      .replace(STRIP_LEADING_CONNECTORS_REGEX, "")
      .trim();
    const result = classifyFallbackClause({
      cleanClause,
      context,
      prevWasOwnership,
      rawCategoryDrafts,
      rawSettlementDrafts,
      rawWalletDrafts,
      existingWalletNotices,
    });
    prevWasOwnership = result.isOwnership;
    if (!result.handled) {
      txClauses.push(clause);
    }
  }

  const rawDrafts: RawVoiceDraft[] = [];
  // "Kemarin beli kopi 25rb terus parkir 2rb": waktunya berlaku sampai ada waktu lain.
  let date = referenceDate;
  for (const txClause of txClauses) {
    date = resolveDateFromClause(txClause, referenceDate) ?? date;
    const rawDraft = buildFallbackRawDraftFromClause(txClause, context, date);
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

  const { drafts, walletDrafts, categoryDrafts, settlementDrafts } =
    normalizeVoiceSetupDrafts({
      context,
      rawDrafts,
      rawWalletDrafts,
      rawCategoryDrafts,
      rawSettlementDrafts,
    });

  const summary = buildSetupFallbackSummary({
    walletCount: walletDrafts.length,
    categoryCount: categoryDrafts.length,
    settlementCount: settlementDrafts.length,
    txCount: drafts.length,
    existingWalletNotices,
  });

  return { drafts, walletDrafts, categoryDrafts, settlementDrafts, summary };
}
