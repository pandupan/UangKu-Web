import type { SplitModeValue, TransactionTypeValue } from "./accounting";
import { personalExpense } from "./accounting";
import { coupleQueries, toCoupleOverview } from "./couple";
import { formatD1Timestamp, readAll } from "./d1";
import { formatDateID, formatMonthLabel, toDateKey } from "./dates";
import { ApiError } from "./http";
import type { PdfDataScope } from "./pdf-report";
import type { Period } from "./period";
import { dateRange, isCalendarDate, monthRange } from "./period";
import { ACTIVE_SPACE_ID, PERSONAL_SCOPE, SHARED_SCOPE } from "./sql";
import type { TransactionItem } from "./transactions/rows";
import { NEWEST_FIRST, transactionsQuery } from "./transactions/rows";

export interface ExportRequest {
  dataScope: PdfDataScope;
  endDate: string | null;
  format: "csv" | "json" | "pdf";
  label: string;
  month: string | null;
  /** Null berarti semua waktu. */
  period: Period | null;
  periodLabel: string;
  scope: "all" | "month" | "range";
  startDate: string | null;
}

const FILENAME_PREFIX: Record<PdfDataScope, string> = {
  all: "",
  personal: "pribadi-",
  couple: "pasangan-",
};

/** Hutang dan piutang pasangan tidak ikut, karena masing-masing hanya milik pencatatnya. */
const CASHFLOW = `t."type" IN ('INCOME', 'EXPENSE', 'TRANSFER')`;
const SCOPE_CONDITION: Record<PdfDataScope, string> = {
  personal: `t."userId" = ?1 AND t."isCoupleShared" = 0`,
  couple: `${SHARED_SCOPE} AND ${CASHFLOW}`,
  all: `(${PERSONAL_SCOPE} OR (t."coupleSpaceId" = ${ACTIVE_SPACE_ID}
    AND t."isCoupleShared" = 1 AND ${CASHFLOW}))`,
};

function readChoice<T extends string>(
  params: URLSearchParams,
  name: string,
  choices: readonly [T, ...T[]]
): T {
  const value = params.get(name)?.trim().toLowerCase() || choices[0];
  const choice = choices.find((item) => item === value);
  if (!choice) {
    throw new ApiError(
      400,
      `Parameter ${name} harus bernilai ${choices.join(", ")}.`
    );
  }
  return choice;
}

function readDate(params: URLSearchParams, name: string, label: string) {
  const value = params.get(name)?.trim() ?? "";
  if (!isCalendarDate(value)) {
    throw new ApiError(400, `${label} harus tanggal berformat YYYY-MM-DD.`);
  }
  return value;
}

export function parseExportRequest(params: URLSearchParams): ExportRequest {
  const base = {
    scope: readChoice(params, "scope", ["month", "range", "all"]),
    format: readChoice(params, "format", ["csv", "json", "pdf"]),
    dataScope: readChoice(params, "dataScope", ["all", "personal", "couple"]),
    month: null,
    startDate: null,
    endDate: null,
  };
  if (base.scope === "all") {
    return {
      ...base,
      label: "semua",
      periodLabel: "Keseluruhan",
      period: null,
    };
  }
  if (base.scope === "month") {
    const { month, ...period } = monthRange(params.get("month"));
    return {
      ...base,
      month,
      period,
      label: month,
      periodLabel: formatMonthLabel(month),
    };
  }
  const startDate = readDate(params, "startDate", "Tanggal mulai");
  const endDate = readDate(params, "endDate", "Tanggal selesai");
  if (startDate > endDate) {
    throw new ApiError(
      400,
      "Tanggal mulai tidak boleh lebih akhir dari tanggal selesai."
    );
  }
  return {
    ...base,
    startDate,
    endDate,
    label: `${startDate}-sd-${endDate}`,
    periodLabel: `${formatDateID(startDate)} - ${formatDateID(endDate)}`,
    period: dateRange(startDate, endDate),
  };
}

const CSV_HEADERS = [
  "Tanggal",
  "Jenis",
  "Deskripsi",
  "Kategori",
  "Dompet",
  "Dompet Tujuan",
  "Nominal (Rp)",
  "Mode Pasangan",
  "Pihak",
  "Status Hutang/Piutang",
];
const TYPE_LABELS: Record<TransactionTypeValue, string> = {
  INCOME: "Pemasukan",
  EXPENSE: "Pengeluaran",
  TRANSFER: "Transfer",
  DEBT: "Hutang",
  RECEIVABLE: "Piutang",
};
const DEBT_STATUS_LABELS = {
  UNPAID: "Belum Lunas",
  PENDING_CONFIRMATION: "Menunggu Konfirmasi",
  SETTLED: "Lunas",
};
const SPLIT_LABELS: Partial<Record<SplitModeValue, string>> = {
  EACH_PAYS: "Bayar Masing-Masing",
  EQUAL: "Patungan 50/50",
  CUSTOM: "Patungan Kustom",
};
const FORMULA_START_REGEX = /^[=+\-@\t\r]/u;
const NEEDS_QUOTES_REGEX = /[",\r\n]/u;

/** Teks yang diawali tanda rumus diberi petik supaya Excel tidak menjalankannya. */
export function escapeCsvCell(value: string | number): string {
  const text = String(value);
  const safe =
    typeof value === "string" && FORMULA_START_REGEX.test(text)
      ? `'${text}`
      : text;
  return NEEDS_QUOTES_REGEX.test(safe)
    ? `"${safe.replaceAll('"', '""')}"`
    : safe;
}

const secondWalletName = (tx: TransactionItem) =>
  (tx.splitMode === "EACH_PAYS" ? tx.partnerWallet : tx.targetWallet)?.name;

/** BOM di awal membuat Excel membaca berkas sebagai UTF-8. */
export function buildExportCsv(
  transactions: readonly TransactionItem[]
): string {
  const rows = transactions.map((tx) => [
    toDateKey(tx.date),
    TYPE_LABELS[tx.type],
    tx.description,
    tx.category?.name ?? "",
    tx.wallet?.name ?? "",
    secondWalletName(tx) ?? "",
    tx.amount,
    SPLIT_LABELS[tx.splitMode ?? "NONE"] ??
      (tx.isCoupleShared ? "Bersama" : ""),
    tx.counterpartyName || (tx.counterpartyUser?.name ?? ""),
    tx.debtStatus ? DEBT_STATUS_LABELS[tx.debtStatus] : "",
  ]);
  const lines = [CSV_HEADERS, ...rows].map((row) =>
    row.map(escapeCsvCell).join(",")
  );
  return `\uFEFF${lines.join("\r\n")}`;
}

function buildExportJson(
  { dataScope, endDate, label, month, scope, startDate }: ExportRequest,
  transactions: readonly TransactionItem[],
  userId: string
): string {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of transactions) {
    totalExpense += personalExpense(tx, userId);
    totalIncome += tx.type === "INCOME" && tx.userId === userId ? tx.amount : 0;
  }
  return JSON.stringify(
    {
      dataScope,
      exportedAt: new Date().toISOString(),
      scope,
      label,
      range: { month, startDate, endDate },
      summary: {
        totalIncome,
        totalExpense,
        netCashflow: totalIncome - totalExpense,
        count: transactions.length,
      },
      transactions,
    },
    null,
    2
  );
}

/** Membuat berkas ekspor sesuai permintaan, siap diunduh. */
export async function buildExportFile(
  db: D1Database,
  user: { id: string; name: string },
  request: ExportRequest
): Promise<{ body: BodyInit; contentType: string; filename: string }> {
  const { dataScope, format, label, period, periodLabel } = request;
  const { transactions, ...coupleRows } = await readAll(db, {
    ...coupleQueries(db, user.id, period),
    transactions: transactionsQuery(
      db,
      `${SCOPE_CONDITION[dataScope]} ${period ? 'AND t."date" >= ?2 AND t."date" < ?3' : ""}
       ORDER BY ${NEWEST_FIRST}`,
      user.id,
      ...(period
        ? [formatD1Timestamp(period.start), formatD1Timestamp(period.end)]
        : [])
    ),
  });
  const couple = toCoupleOverview(user.id, coupleRows);
  if (dataScope === "couple" && !couple) {
    throw new ApiError(
      400,
      "Kamu belum terhubung ke Ruang Pasangan aktif.",
      "NO_ACTIVE_COUPLE"
    );
  }

  const name = `${FILENAME_PREFIX[dataScope]}${label}.${format}`;
  if (format === "csv") {
    return {
      body: buildExportCsv(transactions),
      contentType: "text/csv; charset=utf-8",
      filename: `uangku-ekspor-${name}`,
    };
  }
  if (format === "json") {
    return {
      body: buildExportJson(request, transactions, user.id),
      contentType: "application/json; charset=utf-8",
      filename: `uangku-ekspor-${name}`,
    };
  }

  const wallets = {
    all: coupleRows.wallets,
    personal: coupleRows.wallets
      .filter((wallet) => wallet.isOwner && wallet.type !== "SHARED")
      .map((wallet) => ({ ...wallet, isSharedWithPartner: false })),
    couple: couple?.wallets ?? [],
  };
  // pdf-lib besar, jadi hanya dimuat saat dibutuhkan.
  const { generateUangkuPdfReport } = await import("./pdf-report");
  const pdf = await generateUangkuPdfReport({
    ownerName: user.name,
    periodLabel,
    dataScope,
    currentUserId: user.id,
    wallets: wallets[dataScope],
    coupleSummary:
      couple && dataScope !== "personal"
        ? {
            spaceName: couple.space.name,
            partnerName: couple.partner?.name ?? null,
            totalSharedBalance: couple.summary.totalSharedBalance,
            totalSharedExpense: couple.summary.totalSharedExpense,
            netDebtText: couple.netDebtText,
          }
        : null,
    transactions: transactions.map((tx) => ({
      ...tx,
      categoryName: tx.category?.name ?? null,
      walletName: tx.wallet?.name ?? null,
      targetWalletName: tx.targetWallet?.name ?? null,
      partnerWalletName: tx.partnerWallet?.name ?? null,
      counterpartyName: tx.counterpartyName ?? tx.counterpartyUser?.name,
    })),
  });
  return {
    body: new Uint8Array(pdf),
    contentType: "application/pdf",
    filename: `uangku-laporan-${name}`,
  };
}
