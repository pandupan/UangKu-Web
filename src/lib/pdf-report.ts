import type { PDFFont, PDFPage, RGB } from "pdf-lib";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { formatIDR } from "./accounting";

export type PdfDataScope = "all" | "personal" | "couple";

export interface PdfReportTransaction {
  amount: number;
  categoryName: string | null;
  counterpartyName?: string | null;
  counterpartyUserId?: string | null;
  date: Date | string;
  debtStatus?: "UNPAID" | "PENDING_CONFIRMATION" | "SETTLED" | null;
  description: string;
  id: string;
  isCoupleShared: boolean;
  partnerShareAmount?: number | null;
  partnerWalletName?: string | null;
  payerShareAmount?: number | null;
  splitMode?: "NONE" | "EQUAL" | "CUSTOM" | "EACH_PAYS" | null;
  targetWalletName?: string | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
  userId: string;
  walletName: string | null;
}

export interface PdfReportWallet {
  balance: number;
  isSharedWithPartner?: boolean;
  name: string;
  type: string;
}

export interface PdfReportCoupleSummary {
  netDebtText: string;
  partnerName?: string | null;
  spaceName: string;
  totalSharedBalance: number;
  totalSharedExpense: number;
}

export interface PdfReportInput {
  coupleSummary?: PdfReportCoupleSummary | null;
  currentUserId?: string;
  dataScope: PdfDataScope;
  generatedAt?: Date;
  ownerName: string;
  periodLabel: string;
  transactions: readonly PdfReportTransaction[];
  wallets?: readonly PdfReportWallet[];
}

// A4 dimensions in PDF points (72 pt = 1 in)
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 36;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const FOOTER_RULE_Y = 40;
const FOOTER_TEXT_Y = 26;
const FOOTER_SAFE_Y = 58;

// UangKU Pelesir brand palette adapted for crisp light-paper PDF printing
const COLOR_CHARCOAL = hexToRgb("#161618");
const COLOR_INK = hexToRgb("#111111");
const COLOR_WHITE = hexToRgb("#FFFFFF");
const COLOR_CREAM_TEXT = hexToRgb("#E9E6F0");
const COLOR_KUNING = hexToRgb("#FFD54F");
const COLOR_MINT = hexToRgb("#8AE8A8");
const COLOR_MINT_TEXT = hexToRgb("#157347");
const COLOR_ORANYE = hexToRgb("#E85D26");
const COLOR_ORANYE_TEXT = hexToRgb("#C2410C");
const COLOR_LAVENDER = hexToRgb("#A78BFA");
const COLOR_LAVENDER_TEXT = hexToRgb("#5B21B6");
const COLOR_LAVENDER_SOFT = hexToRgb("#F5F2FC");
const COLOR_SKY = hexToRgb("#38BDF8");
const COLOR_ROW_ALT = hexToRgb("#F5F4F8");
const COLOR_SURFACE_SOFT = hexToRgb("#FAF8F4");
const COLOR_TRACK = hexToRgb("#E9E7F0");
const COLOR_BORDER = hexToRgb("#CFCBD9");
const COLOR_DIVIDER = hexToRgb("#E4E1EC");
const COLOR_MUTED = hexToRgb("#5D5A6E");
const COLOR_MUTED_LIGHT = hexToRgb("#7B788C");

const BAR_PALETTE: readonly RGB[] = [
  COLOR_ORANYE,
  COLOR_KUNING,
  COLOR_LAVENDER,
  COLOR_MINT,
  COLOR_SKY,
];

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const TX_TYPE_LABELS: Readonly<Record<PdfReportTransaction["type"], string>> = {
  INCOME: "Pemasukan",
  EXPENSE: "Pengeluaran",
  TRANSFER: "Transfer",
  DEBT: "Hutang",
  RECEIVABLE: "Piutang",
};

const SCOPE_LABELS: Readonly<Record<PdfDataScope, string>> = {
  all: "Semua Data",
  personal: "Pribadi",
  couple: "Pasangan",
};

const WALLET_TYPE_LABELS: Readonly<Record<string, string>> = {
  CASH: "Tunai",
  BANK: "Bank",
  EWALLET: "E-Wallet",
  INVESTMENT: "Investasi",
  SHARED: "Bersama",
};

// Hoisted sanitization regexes for WinAnsi ASCII safety
const EM_EN_DASH_RE = /[\u2013\u2014\u2015\u2212]/gu;
const SINGLE_QUOTE_RE = /[\u2018\u2019\u201A\u201B\u2032]/gu;
const DOUBLE_QUOTE_RE = /[\u201C\u201D\u201E\u201F\u2033]/gu;
const ELLIPSIS_RE = /\u2026/gu;
const ARROW_RIGHT_RE = /[\u2192\u2794\u27A1]/gu;
const ARROW_LEFT_RE = /\u2190/gu;
const BULLET_DOT_RE = /[\u2022\u00B7\u2023\u25AA\u25CF]/gu;
const CHECKMARK_RE = /[\u2713\u2714\u2705]/gu;
const MULTIPLY_RE = /\u00D7/gu;
const NBSP_RE = /[\u00A0\u2000-\u200B\u202F\u205F\u3000\uFEFF]/gu;
const COMBINING_MARKS_RE = /[\u0300-\u036f]/gu;
const NON_PRINTABLE_ASCII_RE = /[^\x20-\x7E]/gu;
const CONTROL_WS_RE = /[\r\n\t]+/gu;
const MULTI_SPACE_RE = /\s{2,}/gu;

const TABLE_COLUMNS = [
  { key: "date", label: "Tanggal", width: 62, align: "left" as const },
  { key: "type", label: "Jenis", width: 68, align: "left" as const },
  { key: "desc", label: "Deskripsi", width: 151, align: "left" as const },
  { key: "cat", label: "Kategori", width: 76, align: "left" as const },
  { key: "wallet", label: "Dompet", width: 78, align: "left" as const },
  {
    key: "amount",
    label: "Nominal (Rp)",
    width: CONTENT_WIDTH - (62 + 68 + 151 + 76 + 78),
    align: "right" as const,
  },
] as const;

interface CategoryAggregate {
  amount: number;
  name: string;
  percentage: number;
}

interface ReportMetrics {
  netCashflow: number;
  nonCashflowCount: number;
  topCategories: CategoryAggregate[];
  totalCount: number;
  totalExpense: number;
  totalIncome: number;
}

interface PdfContext {
  bold: PDFFont;
  pdfDoc: PDFDocument;
  regular: PDFFont;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

/**
 * Sanitizes any input string into printable ASCII so pdf-lib StandardFonts
 * (WinAnsi encoding) never crash on emojis, em dashes, arrows, or symbols.
 */
export function sanitizeWinAnsi(text: string): string {
  if (!text) {
    return "";
  }
  return text
    .replace(NBSP_RE, " ")
    .replace(CONTROL_WS_RE, " ")
    .replace(EM_EN_DASH_RE, "-")
    .replace(SINGLE_QUOTE_RE, "'")
    .replace(DOUBLE_QUOTE_RE, '"')
    .replace(ELLIPSIS_RE, "...")
    .replace(ARROW_RIGHT_RE, "->")
    .replace(ARROW_LEFT_RE, "<-")
    .replace(BULLET_DOT_RE, "|")
    .replace(CHECKMARK_RE, "v")
    .replace(MULTIPLY_RE, "x")
    .normalize("NFKD")
    .replace(COMBINING_MARKS_RE, "")
    .replace(NON_PRINTABLE_ASCII_RE, "")
    .replace(MULTI_SPACE_RE, " ")
    .trim();
}

function formatWibDate(value: Date | string): string {
  const dateObj = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dateObj.getTime())) {
    return "-";
  }
  const wib = new Date(dateObj.getTime() + 7 * 60 * 60 * 1000);
  const day = String(wib.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS_ID[wib.getUTCMonth()] ?? "Jan";
  const year = wib.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

function formatWibDateTime(value: Date): string {
  const wib = new Date(value.getTime() + 7 * 60 * 60 * 1000);
  const day = String(wib.getUTCDate()).padStart(2, "0");
  const month = SHORT_MONTHS_ID[wib.getUTCMonth()] ?? "Jan";
  const year = wib.getUTCFullYear();
  const hours = String(wib.getUTCHours()).padStart(2, "0");
  const minutes = String(wib.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hours}:${minutes} WIB`;
}

function drawTopRect(
  page: PDFPage,
  x: number,
  topY: number,
  width: number,
  height: number,
  options: {
    borderColor?: RGB;
    borderWidth?: number;
    color?: RGB;
    opacity?: number;
  }
): void {
  page.drawRectangle({
    x,
    y: topY - height,
    width,
    height,
    color: options.color,
    borderColor: options.borderColor,
    borderWidth: options.borderWidth,
    opacity: options.opacity,
  });
}

function truncateTextToWidth(
  rawText: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string {
  const text = sanitizeWinAnsi(rawText);
  if (!text) {
    return "";
  }
  if (maxWidth <= 0) {
    return "";
  }
  if (font.widthOfTextAtSize(text, fontSize) <= maxWidth) {
    return text;
  }
  const suffix = "...";
  const suffixWidth = font.widthOfTextAtSize(suffix, fontSize);
  if (suffixWidth >= maxWidth) {
    return "";
  }

  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = text.slice(0, mid).trimEnd();
    if (font.widthOfTextAtSize(candidate, fontSize) + suffixWidth <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return `${text.slice(0, lo).trimEnd()}${suffix}`;
}

function fitFontSize(
  rawText: string,
  font: PDFFont,
  preferredSize: number,
  minSize: number,
  maxWidth: number
): number {
  const text = sanitizeWinAnsi(rawText);
  let size = preferredSize;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) {
    size -= 0.5;
  }
  return size;
}

function drawSafeText(
  page: PDFPage,
  rawText: string,
  options: {
    align?: "left" | "right" | "center";
    color?: RGB;
    font: PDFFont;
    maxWidth?: number;
    size: number;
    x: number;
    y: number;
  }
): void {
  const content =
    options.maxWidth === undefined
      ? sanitizeWinAnsi(rawText)
      : truncateTextToWidth(
          rawText,
          options.font,
          options.size,
          options.maxWidth
        );
  if (!content) {
    return;
  }
  const width = options.font.widthOfTextAtSize(content, options.size);
  let drawX = options.x;
  if (options.align === "right") {
    drawX = options.x - width;
  } else if (options.align === "center") {
    drawX = options.x - width / 2;
  }
  page.drawText(content, {
    x: drawX,
    y: options.y,
    size: options.size,
    font: options.font,
    color: options.color ?? COLOR_INK,
  });
}

function drawSmilingCoinMascot(
  page: PDFPage,
  centerX: number,
  centerY: number,
  radius: number
): void {
  // White die-cut sticker rim
  page.drawCircle({
    x: centerX,
    y: centerY,
    size: radius + 2.5,
    color: COLOR_WHITE,
  });
  // Thick charcoal ink outline + Kuning Batik coin face
  page.drawCircle({
    x: centerX,
    y: centerY,
    size: radius,
    color: COLOR_KUNING,
    borderColor: COLOR_INK,
    borderWidth: 2,
  });
  // Soft inner coin ring
  page.drawCircle({
    x: centerX,
    y: centerY,
    size: radius * 0.78,
    borderColor: COLOR_INK,
    borderOpacity: 0.16,
    borderWidth: 0.8,
  });
  // Tiny mint sparkle accent at top-right
  page.drawCircle({
    x: centerX + radius * 0.62,
    y: centerY + radius * 0.72,
    size: radius * 0.24,
    color: COLOR_MINT,
    borderColor: COLOR_INK,
    borderWidth: 1,
  });
  // Rosy blush cheeks
  const cheekOffsetX = radius * 0.48;
  const cheekY = centerY - radius * 0.12;
  page.drawCircle({
    x: centerX - cheekOffsetX,
    y: cheekY,
    size: radius * 0.16,
    color: COLOR_ORANYE,
    opacity: 0.55,
  });
  page.drawCircle({
    x: centerX + cheekOffsetX,
    y: cheekY,
    size: radius * 0.16,
    color: COLOR_ORANYE,
    opacity: 0.55,
  });
  // Happy eyes with white shine dots
  const eyeOffsetX = radius * 0.3;
  const eyeY = centerY + radius * 0.2;
  const eyeR = radius * 0.13;
  page.drawCircle({
    x: centerX - eyeOffsetX,
    y: eyeY,
    size: eyeR,
    color: COLOR_INK,
  });
  page.drawCircle({
    x: centerX + eyeOffsetX,
    y: eyeY,
    size: eyeR,
    color: COLOR_INK,
  });
  page.drawCircle({
    x: centerX - eyeOffsetX + eyeR * 0.32,
    y: eyeY + eyeR * 0.32,
    size: eyeR * 0.36,
    color: COLOR_WHITE,
  });
  page.drawCircle({
    x: centerX + eyeOffsetX + eyeR * 0.32,
    y: eyeY + eyeR * 0.32,
    size: eyeR * 0.36,
    color: COLOR_WHITE,
  });
  // Grinning mouth arc using connected line segments
  const smileR = radius * 0.34;
  const smileCenterY = centerY - radius * 0.1;
  const segments = 10;
  const startAngle = Math.PI * 1.15;
  const endAngle = Math.PI * 1.85;
  for (let i = 0; i < segments; i += 1) {
    const a1 = startAngle + ((endAngle - startAngle) * i) / segments;
    const a2 = startAngle + ((endAngle - startAngle) * (i + 1)) / segments;
    page.drawLine({
      start: {
        x: centerX + Math.cos(a1) * smileR,
        y: smileCenterY + Math.sin(a1) * smileR * 0.85,
      },
      end: {
        x: centerX + Math.cos(a2) * smileR,
        y: smileCenterY + Math.sin(a2) * smileR * 0.85,
      },
      thickness: 1.8,
      color: COLOR_INK,
    });
  }
}

function resolveEffectiveExpense(
  tx: PdfReportTransaction,
  dataScope: PdfDataScope,
  currentUserId?: string
): number {
  if (dataScope === "couple" || !currentUserId) {
    return tx.amount;
  }
  if (tx.splitMode === "EACH_PAYS") {
    if (tx.userId === currentUserId) {
      return tx.payerShareAmount ?? Math.ceil(tx.amount / 2);
    }
    if (tx.counterpartyUserId === currentUserId) {
      return tx.partnerShareAmount ?? Math.floor(tx.amount / 2);
    }
    return 0;
  }
  return tx.userId === currentUserId ? tx.amount : 0;
}

function computeReportMetrics(input: PdfReportInput): ReportMetrics {
  let totalIncome = 0;
  let totalExpense = 0;
  let nonCashflowCount = 0;
  const categoryMap = new Map<string, number>();

  for (const tx of input.transactions) {
    if (tx.type === "INCOME") {
      if (
        input.dataScope === "couple" ||
        !input.currentUserId ||
        tx.userId === input.currentUserId
      ) {
        totalIncome += tx.amount;
      }
      continue;
    }

    if (tx.type === "EXPENSE") {
      const expenseAmount = resolveEffectiveExpense(
        tx,
        input.dataScope,
        input.currentUserId
      );
      if (expenseAmount > 0) {
        totalExpense += expenseAmount;
        const catName =
          sanitizeWinAnsi(tx.categoryName ?? "") || "Tanpa Kategori";
        categoryMap.set(
          catName,
          (categoryMap.get(catName) ?? 0) + expenseAmount
        );
      }
      continue;
    }

    nonCashflowCount += 1;
  }

  const topCategories = Array.from(categoryMap.entries())
    .map(([name, amount]) => ({
      name,
      amount,
      percentage:
        totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  return {
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    totalCount: input.transactions.length,
    nonCashflowCount,
    topCategories,
  };
}

function drawMainHeader(
  page: PDFPage,
  ctx: PdfContext,
  input: PdfReportInput
): number {
  const bannerHeight = 96;
  const accentHeight = 6;
  drawTopRect(page, 0, PAGE_HEIGHT, PAGE_WIDTH, bannerHeight, {
    color: COLOR_CHARCOAL,
  });
  drawTopRect(page, 0, PAGE_HEIGHT - bannerHeight, PAGE_WIDTH, accentHeight, {
    color: COLOR_KUNING,
  });

  // Cute vector smiling coin mascot
  drawSmilingCoinMascot(page, MARGIN_X + 22, PAGE_HEIGHT - 48, 19);

  const titleX = MARGIN_X + 54;
  drawSafeText(page, "UangKU - Laporan Keuangan", {
    x: titleX,
    y: PAGE_HEIGHT - 43,
    size: 19,
    font: ctx.bold,
    color: COLOR_WHITE,
    maxWidth: 300,
  });
  drawSafeText(page, `Periode: ${input.periodLabel}`, {
    x: titleX,
    y: PAGE_HEIGHT - 61,
    size: 10.5,
    font: ctx.regular,
    color: COLOR_KUNING,
    maxWidth: 300,
  });

  const ownerSafe = sanitizeWinAnsi(input.ownerName) || "Pengguna UangKU";
  drawSafeText(page, `Pemilik: ${ownerSafe}`, {
    x: titleX,
    y: PAGE_HEIGHT - 77,
    size: 8.5,
    font: ctx.regular,
    color: COLOR_CREAM_TEXT,
    maxWidth: 300,
  });

  // Right side: scope badge + timestamp
  const scopeLabel = SCOPE_LABELS[input.dataScope];
  const badgeText = scopeLabel.toUpperCase();
  const badgeW = Math.max(78, ctx.bold.widthOfTextAtSize(badgeText, 8) + 22);
  const badgeX = PAGE_WIDTH - MARGIN_X - badgeW;
  drawTopRect(page, badgeX, PAGE_HEIGHT - 27, badgeW, 20, {
    color: COLOR_KUNING,
    borderColor: COLOR_INK,
    borderWidth: 1,
  });
  drawSafeText(page, badgeText, {
    x: badgeX + badgeW / 2,
    y: PAGE_HEIGHT - 40,
    size: 8,
    font: ctx.bold,
    color: COLOR_INK,
    align: "center",
  });

  const printedAt = formatWibDateTime(input.generatedAt ?? new Date());
  drawSafeText(page, "Dicetak pada", {
    x: PAGE_WIDTH - MARGIN_X,
    y: PAGE_HEIGHT - 63,
    size: 7.5,
    font: ctx.regular,
    color: COLOR_MUTED_LIGHT,
    align: "right",
  });
  drawSafeText(page, printedAt, {
    x: PAGE_WIDTH - MARGIN_X,
    y: PAGE_HEIGHT - 76,
    size: 8.5,
    font: ctx.bold,
    color: COLOR_CREAM_TEXT,
    align: "right",
  });

  return PAGE_HEIGHT - bannerHeight - accentHeight - 18;
}

function drawContinuationHeader(
  page: PDFPage,
  ctx: PdfContext,
  input: PdfReportInput
): number {
  const bannerHeight = 40;
  const accentHeight = 3;
  drawTopRect(page, 0, PAGE_HEIGHT, PAGE_WIDTH, bannerHeight, {
    color: COLOR_CHARCOAL,
  });
  drawTopRect(page, 0, PAGE_HEIGHT - bannerHeight, PAGE_WIDTH, accentHeight, {
    color: COLOR_KUNING,
  });

  drawSmilingCoinMascot(page, MARGIN_X + 12, PAGE_HEIGHT - 20, 10);
  drawSafeText(page, "UangKU - Laporan Keuangan (Lanjutan)", {
    x: MARGIN_X + 30,
    y: PAGE_HEIGHT - 23.5,
    size: 10.5,
    font: ctx.bold,
    color: COLOR_WHITE,
    maxWidth: 280,
  });
  drawSafeText(
    page,
    `${input.periodLabel} | ${SCOPE_LABELS[input.dataScope]}`,
    {
      x: PAGE_WIDTH - MARGIN_X,
      y: PAGE_HEIGHT - 23,
      size: 8.5,
      font: ctx.regular,
      color: COLOR_KUNING,
      align: "right",
      maxWidth: 210,
    }
  );

  return PAGE_HEIGHT - bannerHeight - accentHeight - 16;
}

function formatSignedIdr(amount: number): string {
  if (amount > 0) {
    return `+${formatIDR(amount)}`;
  }
  return formatIDR(amount);
}

function drawKpiRow(
  page: PDFPage,
  ctx: PdfContext,
  topY: number,
  metrics: ReportMetrics
): number {
  const gap = 9;
  const cardWidth = (CONTENT_WIDTH - gap * 3) / 4;
  const cardHeight = 64;

  const netColor =
    metrics.netCashflow >= 0 ? COLOR_MINT_TEXT : COLOR_ORANYE_TEXT;
  const nonCashNote =
    metrics.nonCashflowCount > 0
      ? `${metrics.nonCashflowCount} transfer/hutang`
      : "Catatan periode ini";

  const cards = [
    {
      label: "PEMASUKAN",
      value: formatIDR(metrics.totalIncome),
      sub: "Arus kas masuk",
      accent: COLOR_MINT,
      valueColor: COLOR_MINT_TEXT,
    },
    {
      label: "PENGELUARAN",
      value: formatIDR(metrics.totalExpense),
      sub: "Arus kas keluar",
      accent: COLOR_ORANYE,
      valueColor: COLOR_ORANYE_TEXT,
    },
    {
      label: "ARUS BERSIH",
      value: formatSignedIdr(metrics.netCashflow),
      sub: "Pemasukan - Pengeluaran",
      accent: COLOR_KUNING,
      valueColor: netColor,
    },
    {
      label: "TOTAL TRANSAKSI",
      value: `${metrics.totalCount}`,
      sub: nonCashNote,
      accent: COLOR_LAVENDER,
      valueColor: COLOR_CHARCOAL,
    },
  ];

  for (let idx = 0; idx < cards.length; idx += 1) {
    const card = cards[idx];
    const cardX = MARGIN_X + idx * (cardWidth + gap);
    drawTopRect(page, cardX, topY, cardWidth, cardHeight, {
      color: COLOR_SURFACE_SOFT,
      borderColor: COLOR_INK,
      borderWidth: 1,
    });
    drawTopRect(page, cardX, topY, cardWidth, 5, {
      color: card.accent,
    });
    drawSafeText(page, card.label, {
      x: cardX + 9,
      y: topY - 19,
      size: 7.5,
      font: ctx.bold,
      color: COLOR_MUTED,
      maxWidth: cardWidth - 18,
    });
    const valueSize = fitFontSize(
      card.value,
      ctx.bold,
      13.5,
      9,
      cardWidth - 18
    );
    drawSafeText(page, card.value, {
      x: cardX + 9,
      y: topY - 38,
      size: valueSize,
      font: ctx.bold,
      color: card.valueColor,
      maxWidth: cardWidth - 18,
    });
    drawSafeText(page, card.sub, {
      x: cardX + 9,
      y: topY - 53,
      size: 7,
      font: ctx.regular,
      color: COLOR_MUTED_LIGHT,
      maxWidth: cardWidth - 18,
    });
  }

  return topY - cardHeight - 16;
}

function drawTopCategoriesCard(
  page: PDFPage,
  ctx: PdfContext,
  topY: number,
  metrics: ReportMetrics
): number {
  const rowHeight = 20;
  const headerHeight = 28;
  const rowCount = Math.max(1, metrics.topCategories.length);
  const boxHeight = headerHeight + rowCount * rowHeight + 12;

  drawTopRect(page, MARGIN_X, topY, CONTENT_WIDTH, boxHeight, {
    color: COLOR_WHITE,
    borderColor: COLOR_BORDER,
    borderWidth: 1,
  });
  drawTopRect(page, MARGIN_X, topY, 4, boxHeight, {
    color: COLOR_ORANYE,
  });

  drawSafeText(page, "Top 5 Kategori Pengeluaran", {
    x: MARGIN_X + 13,
    y: topY - 18,
    size: 10.5,
    font: ctx.bold,
    color: COLOR_CHARCOAL,
  });
  if (metrics.totalExpense > 0) {
    drawSafeText(page, `Total: ${formatIDR(metrics.totalExpense)}`, {
      x: MARGIN_X + CONTENT_WIDTH - 12,
      y: topY - 18,
      size: 8.5,
      font: ctx.bold,
      color: COLOR_ORANYE_TEXT,
      align: "right",
    });
  }

  if (metrics.topCategories.length === 0) {
    drawSafeText(page, "Belum ada pengeluaran tercatat pada periode ini.", {
      x: MARGIN_X + 13,
      y: topY - 40,
      size: 8.5,
      font: ctx.regular,
      color: COLOR_MUTED,
    });
    return topY - boxHeight - 14;
  }

  const maxAmount = Math.max(1, ...metrics.topCategories.map((c) => c.amount));
  const labelW = 128;
  const valueW = 114;
  const barX = MARGIN_X + 13 + labelW + 8;
  const barMaxW = CONTENT_WIDTH - 26 - labelW - valueW - 16;

  for (let i = 0; i < metrics.topCategories.length; i += 1) {
    const cat = metrics.topCategories[i];
    const rowTopY = topY - headerHeight - i * rowHeight;
    const barColor = BAR_PALETTE[i % BAR_PALETTE.length] ?? COLOR_KUNING;
    const fillW = Math.max(4, (cat.amount / maxAmount) * barMaxW);

    drawSafeText(page, `${i + 1}. ${cat.name}`, {
      x: MARGIN_X + 13,
      y: rowTopY - 12,
      size: 8.5,
      font: ctx.bold,
      color: COLOR_CHARCOAL,
      maxWidth: labelW,
    });

    // Track + proportional bar
    drawTopRect(page, barX, rowTopY - 3, barMaxW, 11, {
      color: COLOR_TRACK,
    });
    drawTopRect(page, barX, rowTopY - 3, fillW, 11, {
      color: barColor,
      borderColor: COLOR_INK,
      borderWidth: 0.6,
    });

    drawSafeText(page, `${formatIDR(cat.amount)} (${cat.percentage}%)`, {
      x: MARGIN_X + CONTENT_WIDTH - 12,
      y: rowTopY - 12,
      size: 8,
      font: ctx.bold,
      color: COLOR_INK,
      align: "right",
      maxWidth: valueW,
    });
  }

  return topY - boxHeight - 14;
}

function drawWalletsBox(
  page: PDFPage,
  ctx: PdfContext,
  x: number,
  topY: number,
  width: number,
  wallets: readonly PdfReportWallet[]
): number {
  const maxRows = 6;
  const shown = wallets.slice(0, maxRows);
  const extraCount = Math.max(0, wallets.length - shown.length);
  const totalBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const rowH = 16;
  const boxH = 28 + shown.length * rowH + (extraCount > 0 ? 14 : 0) + 22;

  drawTopRect(page, x, topY, width, boxH, {
    color: COLOR_WHITE,
    borderColor: COLOR_BORDER,
    borderWidth: 1,
  });
  drawTopRect(page, x, topY, width, 4, {
    color: COLOR_KUNING,
  });

  drawSafeText(page, "Ringkasan Dompet", {
    x: x + 10,
    y: topY - 18,
    size: 10,
    font: ctx.bold,
    color: COLOR_CHARCOAL,
  });
  drawSafeText(page, `${wallets.length} aktif`, {
    x: x + width - 10,
    y: topY - 18,
    size: 7.5,
    font: ctx.regular,
    color: COLOR_MUTED,
    align: "right",
  });

  let curY = topY - 28;
  for (let i = 0; i < shown.length; i += 1) {
    const w = shown[i];
    if (i % 2 === 1) {
      drawTopRect(page, x + 2, curY, width - 4, rowH, {
        color: COLOR_ROW_ALT,
      });
    }
    const typeLabel = WALLET_TYPE_LABELS[w.type] ?? w.type;
    drawSafeText(page, `${w.name} (${typeLabel})`, {
      x: x + 10,
      y: curY - 11,
      size: 7.8,
      font: ctx.regular,
      color: COLOR_CHARCOAL,
      maxWidth: width - 110,
    });
    drawSafeText(page, formatIDR(w.balance), {
      x: x + width - 10,
      y: curY - 11,
      size: 7.8,
      font: ctx.bold,
      color: COLOR_INK,
      align: "right",
      maxWidth: 92,
    });
    curY -= rowH;
  }

  if (extraCount > 0) {
    drawSafeText(page, `+ ${extraCount} dompet lainnya`, {
      x: x + 10,
      y: curY - 10,
      size: 7.2,
      font: ctx.regular,
      color: COLOR_MUTED,
    });
    curY -= 14;
  }

  drawTopRect(page, x + 2, curY, width - 4, 19, {
    color: COLOR_SURFACE_SOFT,
  });
  page.drawLine({
    start: { x: x + 2, y: curY },
    end: { x: x + width - 2, y: curY },
    thickness: 0.7,
    color: COLOR_BORDER,
  });
  drawSafeText(page, "Total Saldo", {
    x: x + 10,
    y: curY - 13,
    size: 8,
    font: ctx.bold,
    color: COLOR_CHARCOAL,
  });
  drawSafeText(page, formatIDR(totalBalance), {
    x: x + width - 10,
    y: curY - 13,
    size: 8.5,
    font: ctx.bold,
    color: COLOR_CHARCOAL,
    align: "right",
    maxWidth: 110,
  });

  return boxH;
}

function drawCoupleSummaryBox(
  page: PDFPage,
  ctx: PdfContext,
  x: number,
  topY: number,
  width: number,
  couple: PdfReportCoupleSummary,
  minHeight: number
): number {
  const boxH = Math.max(minHeight, 106);

  drawTopRect(page, x, topY, width, boxH, {
    color: COLOR_LAVENDER_SOFT,
    borderColor: COLOR_INK,
    borderWidth: 1,
  });
  drawTopRect(page, x, topY, width, 4, {
    color: COLOR_LAVENDER,
  });

  drawSafeText(page, "Ringkasan Pasangan", {
    x: x + 11,
    y: topY - 18,
    size: 10,
    font: ctx.bold,
    color: COLOR_LAVENDER_TEXT,
    maxWidth: width - 22,
  });

  const subtitle = couple.partnerName
    ? `${couple.spaceName} (${couple.partnerName})`
    : couple.spaceName;
  drawSafeText(page, subtitle, {
    x: x + 11,
    y: topY - 30,
    size: 7.5,
    font: ctx.regular,
    color: COLOR_MUTED,
    maxWidth: width - 22,
  });

  const rows = [
    {
      label: "Total Uang Bersama",
      value: formatIDR(couple.totalSharedBalance),
      color: COLOR_CHARCOAL,
    },
    {
      label: "Pengeluaran Bersama",
      value: formatIDR(couple.totalSharedExpense),
      color: COLOR_ORANYE_TEXT,
    },
  ];

  let curY = topY - 48;
  for (const row of rows) {
    drawSafeText(page, row.label, {
      x: x + 11,
      y: curY,
      size: 7.8,
      font: ctx.regular,
      color: COLOR_MUTED,
      maxWidth: width * 0.52,
    });
    drawSafeText(page, row.value, {
      x: x + width - 11,
      y: curY,
      size: 8.5,
      font: ctx.bold,
      color: row.color,
      align: "right",
      maxWidth: width * 0.45,
    });
    curY -= 16;
  }

  // Highlight net settlement pill inside box
  const pillTop = curY + 4;
  drawTopRect(page, x + 10, pillTop, width - 20, 26, {
    color: COLOR_WHITE,
    borderColor: COLOR_LAVENDER,
    borderWidth: 0.9,
  });
  drawSafeText(page, "Status Patungan Bersih", {
    x: x + 16,
    y: pillTop - 10,
    size: 6.8,
    font: ctx.bold,
    color: COLOR_LAVENDER_TEXT,
  });
  drawSafeText(page, couple.netDebtText || "Sudah impas!", {
    x: x + 16,
    y: pillTop - 21,
    size: 7.8,
    font: ctx.bold,
    color: COLOR_INK,
    maxWidth: width - 32,
  });

  return boxH;
}

function estimateMiddleRowHeight(
  wallets: readonly PdfReportWallet[],
  couple: PdfReportCoupleSummary | null | undefined
): number {
  const walletH =
    wallets.length > 0
      ? 28 +
        Math.min(6, wallets.length) * 16 +
        (wallets.length > 6 ? 14 : 0) +
        22
      : 0;
  const coupleH = couple ? 106 : 0;
  return Math.max(walletH, coupleH);
}

function drawMiddleSummaryRow(
  page: PDFPage,
  ctx: PdfContext,
  topY: number,
  wallets: readonly PdfReportWallet[],
  couple: PdfReportCoupleSummary | null | undefined
): number {
  const hasWallets = wallets.length > 0;
  const hasCouple = Boolean(couple);
  if (!(hasWallets || hasCouple)) {
    return topY;
  }

  if (hasWallets && hasCouple && couple) {
    const gap = 12;
    const leftW = Math.round((CONTENT_WIDTH - gap) * 0.56);
    const rightW = CONTENT_WIDTH - gap - leftW;
    const wH = drawWalletsBox(page, ctx, MARGIN_X, topY, leftW, wallets);
    const cH = drawCoupleSummaryBox(
      page,
      ctx,
      MARGIN_X + leftW + gap,
      topY,
      rightW,
      couple,
      wH
    );
    return topY - Math.max(wH, cH) - 16;
  }

  if (hasWallets) {
    const h = drawWalletsBox(page, ctx, MARGIN_X, topY, CONTENT_WIDTH, wallets);
    return topY - h - 16;
  }

  if (couple) {
    const h = drawCoupleSummaryBox(
      page,
      ctx,
      MARGIN_X,
      topY,
      CONTENT_WIDTH,
      couple,
      100
    );
    return topY - h - 16;
  }

  return topY;
}

function drawTableHeader(
  page: PDFPage,
  ctx: PdfContext,
  topY: number,
  continued: boolean,
  totalCount: number
): number {
  const heading = continued
    ? "Riwayat Transaksi (Lanjutan)"
    : "Riwayat Transaksi";
  drawSafeText(page, heading, {
    x: MARGIN_X,
    y: topY - 12,
    size: 11,
    font: ctx.bold,
    color: COLOR_CHARCOAL,
  });
  drawSafeText(page, `${totalCount} catatan`, {
    x: MARGIN_X + CONTENT_WIDTH,
    y: topY - 12,
    size: 8,
    font: ctx.regular,
    color: COLOR_MUTED,
    align: "right",
  });

  const barTopY = topY - 18;
  const barH = 22;
  drawTopRect(page, MARGIN_X, barTopY, CONTENT_WIDTH, barH, {
    color: COLOR_CHARCOAL,
  });

  let colX = MARGIN_X;
  for (const col of TABLE_COLUMNS) {
    const textX = col.align === "right" ? colX + col.width - 6 : colX + 6;
    drawSafeText(page, col.label, {
      x: textX,
      y: barTopY - 14,
      size: 7.8,
      font: ctx.bold,
      color: COLOR_WHITE,
      align: col.align,
    });
    colX += col.width;
  }

  return barTopY - barH;
}

function getAmountStyle(tx: PdfReportTransaction): {
  color: RGB;
  text: string;
} {
  if (tx.type === "INCOME") {
    return { text: `+${formatIDR(tx.amount)}`, color: COLOR_MINT_TEXT };
  }
  if (tx.type === "EXPENSE") {
    return { text: `-${formatIDR(tx.amount)}`, color: COLOR_ORANYE_TEXT };
  }
  return { text: formatIDR(tx.amount), color: COLOR_LAVENDER_TEXT };
}

function resolveWalletColumnText(tx: PdfReportTransaction): string {
  const source = tx.walletName ?? "-";
  if (tx.type === "TRANSFER" && tx.targetWalletName) {
    return `${source} -> ${tx.targetWalletName}`;
  }
  if (tx.splitMode === "EACH_PAYS" && tx.partnerWalletName) {
    return `${source} / ${tx.partnerWalletName}`;
  }
  return source;
}

function drawTransactionRow(
  page: PDFPage,
  ctx: PdfContext,
  topY: number,
  rowIndex: number,
  tx: PdfReportTransaction
): void {
  const rowH = 19;
  drawTopRect(page, MARGIN_X, topY, CONTENT_WIDTH, rowH, {
    color: rowIndex % 2 === 1 ? COLOR_ROW_ALT : COLOR_WHITE,
  });
  page.drawLine({
    start: { x: MARGIN_X, y: topY - rowH },
    end: { x: MARGIN_X + CONTENT_WIDTH, y: topY - rowH },
    thickness: 0.5,
    color: COLOR_DIVIDER,
  });

  const amountStyle = getAmountStyle(tx);
  const typeLabel =
    tx.isCoupleShared && tx.splitMode === "EQUAL"
      ? "Patungan"
      : (TX_TYPE_LABELS[tx.type] ?? tx.type);
  const catLabel =
    tx.type === "TRANSFER" ? "Transfer" : (tx.categoryName ?? "-");

  const values = [
    formatWibDate(tx.date),
    typeLabel,
    tx.description || "-",
    catLabel,
    resolveWalletColumnText(tx),
    amountStyle.text,
  ];

  let colX = MARGIN_X;
  for (let i = 0; i < TABLE_COLUMNS.length; i += 1) {
    const col = TABLE_COLUMNS[i];
    const value = values[i] ?? "";
    const isAmount = col.key === "amount";
    const isDesc = col.key === "desc";
    const textX = col.align === "right" ? colX + col.width - 6 : colX + 6;
    drawSafeText(page, value, {
      x: textX,
      y: topY - 12.5,
      size: 7.5,
      font: isAmount || isDesc ? ctx.bold : ctx.regular,
      color: isAmount ? amountStyle.color : COLOR_CHARCOAL,
      align: col.align,
      maxWidth: col.width - 11,
    });
    colX += col.width;
  }
}

function drawFooters(ctx: PdfContext, input: PdfReportInput): void {
  const pages = ctx.pdfDoc.getPages();
  const totalPages = pages.length;
  const centerText = `${SCOPE_LABELS[input.dataScope]} | ${input.periodLabel}`;

  for (let i = 0; i < totalPages; i += 1) {
    const page = pages[i];
    page.drawLine({
      start: { x: MARGIN_X, y: FOOTER_RULE_Y },
      end: { x: PAGE_WIDTH - MARGIN_X, y: FOOTER_RULE_Y },
      thickness: 0.7,
      color: COLOR_BORDER,
    });
    drawSafeText(page, "UangKU - Laporan Keuangan", {
      x: MARGIN_X,
      y: FOOTER_TEXT_Y,
      size: 7.8,
      font: ctx.regular,
      color: COLOR_MUTED,
    });
    drawSafeText(page, centerText, {
      x: PAGE_WIDTH / 2,
      y: FOOTER_TEXT_Y,
      size: 7.3,
      font: ctx.regular,
      color: COLOR_MUTED_LIGHT,
      align: "center",
      maxWidth: 230,
    });
    drawSafeText(page, `Halaman ${i + 1} dari ${totalPages}`, {
      x: PAGE_WIDTH - MARGIN_X,
      y: FOOTER_TEXT_Y,
      size: 7.8,
      font: ctx.bold,
      color: COLOR_CHARCOAL,
      align: "right",
    });
  }
}

/**
 * Generates a crisp, multi-page A4 binary PDF financial report for UangKU
 * using pure JavaScript `pdf-lib` (fully compatible with Cloudflare Workers).
 */
export async function generateUangkuPdfReport(
  input: PdfReportInput
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizeWinAnsi(`UangKU - Laporan Keuangan - ${input.periodLabel}`)
  );
  pdfDoc.setAuthor("UangKU");
  pdfDoc.setCreator("UangKU");
  pdfDoc.setProducer("UangKU (pdf-lib)");
  pdfDoc.setCreationDate(input.generatedAt ?? new Date());

  const [regular, bold] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
  ]);

  const ctx: PdfContext = { pdfDoc, regular, bold };
  const metrics = computeReportMetrics(input);
  const wallets = input.wallets ?? [];

  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let cursorY = drawMainHeader(page, ctx, input);
  cursorY = drawKpiRow(page, ctx, cursorY, metrics);
  cursorY = drawTopCategoriesCard(page, ctx, cursorY, metrics);

  const middleNeeded = estimateMiddleRowHeight(wallets, input.coupleSummary);
  if (middleNeeded > 0 && cursorY - middleNeeded < FOOTER_SAFE_Y) {
    page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    cursorY = drawContinuationHeader(page, ctx, input);
  }
  cursorY = drawMiddleSummaryRow(
    page,
    ctx,
    cursorY,
    wallets,
    input.coupleSummary
  );

  // Need at least heading + column header + 1 row before starting the table
  if (cursorY - 62 < FOOTER_SAFE_Y) {
    page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    cursorY = drawContinuationHeader(page, ctx, input);
  }
  cursorY = drawTableHeader(
    page,
    ctx,
    cursorY,
    false,
    input.transactions.length
  );

  if (input.transactions.length === 0) {
    drawTopRect(page, MARGIN_X, cursorY, CONTENT_WIDTH, 34, {
      color: COLOR_SURFACE_SOFT,
      borderColor: COLOR_BORDER,
      borderWidth: 0.7,
    });
    drawSafeText(
      page,
      "Tidak ada transaksi pada periode dan cakupan data ini.",
      {
        x: PAGE_WIDTH / 2,
        y: cursorY - 20,
        size: 8.5,
        font: ctx.regular,
        color: COLOR_MUTED,
        align: "center",
      }
    );
  } else {
    const rowH = 19;
    for (let i = 0; i < input.transactions.length; i += 1) {
      if (cursorY - rowH < FOOTER_SAFE_Y) {
        page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        cursorY = drawContinuationHeader(page, ctx, input);
        cursorY = drawTableHeader(
          page,
          ctx,
          cursorY,
          true,
          input.transactions.length
        );
      }
      drawTransactionRow(page, ctx, cursorY, i, input.transactions[i]);
      cursorY -= rowH;
    }
  }

  drawFooters(ctx, input);
  return pdfDoc.save();
}
