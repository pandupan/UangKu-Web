import { env } from "cloudflare:workers";
import type { WalletSnapshot } from "@/lib/accounting";
import { calculateCoupleDashboardSummary } from "@/lib/accounting";
import {
  ApiError,
  buildExportCsv,
  buildExportJsonPayload,
  formatNetDebtText,
  getUserActiveCoupleSpace,
  handleApiError,
  parseMonthRange,
  requireSession,
  TRANSACTION_INCLUDE,
} from "@/lib/api-helpers";
import type {
  PdfDataScope,
  PdfReportCoupleSummary,
  PdfReportTransaction,
  PdfReportWallet,
} from "@/lib/pdf-report";
import { generateUangkuPdfReport } from "@/lib/pdf-report";
import type { AppPrismaClient } from "@/lib/prisma";
import { createPrismaClient } from "@/lib/prisma";

type ExportScope = "month" | "range" | "all";
type ExportFormat = "pdf" | "csv" | "json";
type ActiveCoupleSpace = NonNullable<
  Awaited<ReturnType<typeof getUserActiveCoupleSpace>>
>;

interface ParsedExportRequest {
  dataScope: PdfDataScope;
  end: Date | null;
  endDate: string | null;
  format: ExportFormat;
  label: string;
  month: string | null;
  periodLabel: string;
  scope: ExportScope;
  start: Date | null;
  startDate: string | null;
}

interface WalletRowLike {
  balance: number;
  coupleSpaceId: string | null;
  id: string;
  isArchived: boolean;
  isSharedWithPartner: boolean;
  name: string;
  type: "CASH" | "BANK" | "EWALLET" | "INVESTMENT" | "SHARED";
  userId: string;
}

interface CoupleSummaryTxRow {
  amount: number;
  counterpartyUserId: string | null;
  coupleSpaceId: string | null;
  debtStatus: "UNPAID" | "PENDING_CONFIRMATION" | "SETTLED" | null;
  id: string;
  isCoupleShared: boolean;
  linkedTransactionId: string | null;
  partnerShareAmount: number | null;
  partnerWalletId: string | null;
  payerShareAmount: number | null;
  splitMode: "NONE" | "EQUAL" | "CUSTOM" | "EACH_PAYS" | null;
  targetWalletId: string | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
  userId: string;
  walletId: string | null;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/u;
const SAFE_FILENAME_REGEX = /[^a-zA-Z0-9_-]+/gu;
const CASHFLOW_AND_TRANSFER_TYPES = [
  "INCOME" as const,
  "EXPENSE" as const,
  "TRANSFER" as const,
];

const FULL_MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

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

function parseValidDateOnly(value: string | null, fieldLabel: string): string {
  const trimmed = value?.trim() ?? "";
  if (!DATE_ONLY_REGEX.test(trimmed)) {
    throw new ApiError(400, `${fieldLabel} harus berformat YYYY-MM-DD.`);
  }
  const [y, m, d] = trimmed.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new ApiError(400, `${fieldLabel} bukan tanggal kalender yang valid.`);
  }
  return trimmed;
}

function formatMonthPeriodLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const monthIdx = Number(monthStr) - 1;
  const monthName = FULL_MONTHS_ID[monthIdx] ?? monthStr;
  return `${monthName} ${yearStr}`;
}

function formatRangePeriodLabel(startDate: string, endDate: string): string {
  const [sy, sm, sd] = startDate.split("-");
  const [ey, em, ed] = endDate.split("-");
  const sMonth = SHORT_MONTHS_ID[Number(sm) - 1] ?? sm;
  const eMonth = SHORT_MONTHS_ID[Number(em) - 1] ?? em;

  if (sy === ey && sm === em) {
    return `${sd}-${ed} ${eMonth} ${ey}`;
  }
  return `${sd} ${sMonth} ${sy} - ${ed} ${eMonth} ${ey}`;
}

function parseExportRequest(url: URL): ParsedExportRequest {
  const params = url.searchParams;
  const rawScope = params.get("scope")?.trim().toLowerCase() || "month";
  const rawFormat = params.get("format")?.trim().toLowerCase() || "csv";
  const rawDataScope = params.get("dataScope")?.trim().toLowerCase() || "all";

  if (rawScope !== "month" && rawScope !== "range" && rawScope !== "all") {
    throw new ApiError(
      400,
      "Parameter scope harus bernilai month, range, atau all."
    );
  }
  if (rawFormat !== "pdf" && rawFormat !== "csv" && rawFormat !== "json") {
    throw new ApiError(
      400,
      "Parameter format harus bernilai pdf, csv, atau json."
    );
  }
  if (
    rawDataScope !== "all" &&
    rawDataScope !== "personal" &&
    rawDataScope !== "couple"
  ) {
    throw new ApiError(
      400,
      "Parameter dataScope harus bernilai all, personal, atau couple."
    );
  }

  if (rawScope === "all") {
    return {
      scope: "all",
      format: rawFormat,
      dataScope: rawDataScope,
      label: "semua",
      periodLabel: "Keseluruhan",
      month: null,
      startDate: null,
      endDate: null,
      start: null,
      end: null,
    };
  }

  if (rawScope === "month") {
    const range = parseMonthRange(params.get("month"));
    return {
      scope: "month",
      format: rawFormat,
      dataScope: rawDataScope,
      label: range.month,
      periodLabel: formatMonthPeriodLabel(range.month),
      month: range.month,
      startDate: null,
      endDate: null,
      start: range.start,
      end: range.end,
    };
  }

  const startDate = parseValidDateOnly(
    params.get("startDate"),
    "Tanggal mulai"
  );
  const endDate = parseValidDateOnly(params.get("endDate"), "Tanggal selesai");
  if (startDate > endDate) {
    throw new ApiError(
      400,
      "Tanggal mulai tidak boleh lebih akhir dari tanggal selesai."
    );
  }

  const [endY, endM, endD] = endDate.split("-").map(Number);
  return {
    scope: "range",
    format: rawFormat,
    dataScope: rawDataScope,
    label: `${startDate}-sd-${endDate}`,
    periodLabel: formatRangePeriodLabel(startDate, endDate),
    month: null,
    startDate,
    endDate,
    start: new Date(`${startDate}T00:00:00.000Z`),
    end: new Date(Date.UTC(endY, endM - 1, endD + 1, 0, 0, 0, 0)),
  };
}

function getScopeFilenamePrefix(dataScope: PdfDataScope): string {
  if (dataScope === "personal") {
    return "pribadi-";
  }
  if (dataScope === "couple") {
    return "pasangan-";
  }
  return "";
}

function buildSafeExportLabel(
  dataScope: PdfDataScope,
  baseLabel: string
): string {
  const prefix = getScopeFilenamePrefix(dataScope);
  return `${prefix}${baseLabel}`.replace(SAFE_FILENAME_REGEX, "-") || "uangku";
}

function formatServerTimingHeader(parts: {
  authMs: number;
  dbMs: number;
  renderMs: number;
  totalMs: number;
}): string {
  return [
    `auth;dur=${parts.authMs.toFixed(1)}`,
    `db;dur=${parts.dbMs.toFixed(1)}`,
    `render;dur=${parts.renderMs.toFixed(1)}`,
    `total;dur=${parts.totalMs.toFixed(1)}`,
  ].join(", ");
}

function resolveScopeWhere(params: {
  activeSpace: ActiveCoupleSpace | null;
  dataScope: PdfDataScope;
  sharedWalletIds: readonly string[];
  userId: string;
}): Record<string, unknown> {
  const { activeSpace, dataScope, sharedWalletIds, userId } = params;
  if (dataScope === "personal") {
    return { userId, isCoupleShared: false };
  }
  if (dataScope === "couple" && activeSpace) {
    return {
      OR: [
        {
          coupleSpaceId: activeSpace.id,
          isCoupleShared: true,
          type: { in: CASHFLOW_AND_TRANSFER_TYPES },
        },
        ...(sharedWalletIds.length > 0
          ? [
              {
                walletId: { in: sharedWalletIds },
                type: { in: CASHFLOW_AND_TRANSFER_TYPES },
              },
            ]
          : []),
      ],
    };
  }
  return {
    OR: [
      { userId },
      ...(activeSpace
        ? [
            {
              coupleSpaceId: activeSpace.id,
              isCoupleShared: true,
              type: { in: CASHFLOW_AND_TRANSFER_TYPES },
            },
          ]
        : []),
    ],
  };
}

function collectPdfWallets(
  dataScope: PdfDataScope,
  ownedWallets: readonly WalletRowLike[],
  coupleWallets: readonly WalletRowLike[]
): PdfReportWallet[] {
  const map = new Map<string, PdfReportWallet>();
  const addWallet = (w: WalletRowLike, forceNotShared = false) => {
    map.set(w.id, {
      name: w.name,
      type: w.type,
      balance: w.balance,
      isSharedWithPartner: forceNotShared ? false : w.isSharedWithPartner,
    });
  };

  if (dataScope === "personal") {
    for (const w of ownedWallets) {
      if (w.type !== "SHARED") {
        addWallet(w, true);
      }
    }
    return Array.from(map.values());
  }

  if (dataScope === "couple") {
    for (const w of coupleWallets) {
      addWallet(w);
    }
    return Array.from(map.values());
  }

  for (const w of ownedWallets) {
    addWallet(w);
  }
  for (const w of coupleWallets) {
    if (!map.has(w.id)) {
      addWallet(w);
    }
  }
  return Array.from(map.values());
}

function buildCoupleReportSummary(params: {
  activeSpace: ActiveCoupleSpace;
  coupleWallets: readonly WalletRowLike[];
  periodTransactions: readonly CoupleSummaryTxRow[];
  unsettledObligations: readonly CoupleSummaryTxRow[];
}): PdfReportCoupleSummary {
  const {
    activeSpace,
    coupleWallets,
    periodTransactions,
    unsettledObligations,
  } = params;
  const memberIds = activeSpace.members.map((member) => member.userId);
  const memberNames = new Map<string, string>(
    activeSpace.members.map((member) => [member.userId, member.user.name])
  );
  const walletSnapshots: WalletSnapshot[] = coupleWallets.map((w) => ({
    id: w.id,
    userId: w.userId,
    coupleSpaceId: w.coupleSpaceId,
    type: w.type,
    balance: w.balance,
    isSharedWithPartner: w.isSharedWithPartner,
    isArchived: w.isArchived,
  }));

  const summaryTxMap = new Map<string, CoupleSummaryTxRow>();
  for (const tx of periodTransactions) {
    if (tx.type === "INCOME" || tx.type === "EXPENSE") {
      summaryTxMap.set(tx.id, tx);
    }
  }
  for (const tx of unsettledObligations) {
    summaryTxMap.set(tx.id, tx);
  }

  const calculated = calculateCoupleDashboardSummary({
    coupleSpaceId: activeSpace.id,
    memberIds,
    wallets: walletSnapshots,
    transactions: Array.from(summaryTxMap.values()),
  });

  return {
    spaceName: activeSpace.name,
    partnerName: activeSpace.partner?.name ?? null,
    totalSharedBalance: calculated.totalSharedBalance,
    totalSharedExpense: calculated.totalSharedExpense,
    netDebtText: formatNetDebtText(calculated.netDebt, memberNames),
  };
}

function fetchCoupleWalletsIfNeeded(
  prisma: AppPrismaClient,
  activeSpace: ActiveCoupleSpace | null,
  dataScope: PdfDataScope
): Promise<WalletRowLike[]> {
  if (!activeSpace || dataScope === "personal") {
    return Promise.resolve([]);
  }
  const memberIds = activeSpace.members.map((member) => member.userId);
  return prisma.wallet.findMany({
    where: {
      isArchived: false,
      OR: [
        { coupleSpaceId: activeSpace.id },
        { userId: { in: memberIds }, isSharedWithPartner: true },
      ],
    },
    orderBy: [{ type: "desc" }, { createdAt: "asc" }],
  });
}

async function fetchExportDataset(
  prisma: AppPrismaClient,
  userId: string,
  parsed: ParsedExportRequest
) {
  const [activeSpace, ownedWallets] = await Promise.all([
    getUserActiveCoupleSpace(prisma, userId),
    prisma.wallet.findMany({
      where: { userId, isArchived: false },
      orderBy: [{ createdAt: "asc" }],
    }),
  ]);

  if (parsed.dataScope === "couple" && !activeSpace) {
    throw new ApiError(
      400,
      "Kamu belum terhubung ke Ruang Pasangan aktif.",
      "NO_ACTIVE_COUPLE"
    );
  }

  const coupleWallets = await fetchCoupleWalletsIfNeeded(
    prisma,
    activeSpace,
    parsed.dataScope
  );
  const scopeWhere = resolveScopeWhere({
    activeSpace,
    dataScope: parsed.dataScope,
    sharedWalletIds: coupleWallets.map((w) => w.id),
    userId,
  });
  const dateFilter =
    parsed.start && parsed.end
      ? [{ date: { gte: parsed.start, lt: parsed.end } }]
      : [];
  const loadDebt =
    parsed.format === "pdf" &&
    parsed.dataScope !== "personal" &&
    Boolean(activeSpace);

  const [transactions, unsettledObligations] = await Promise.all([
    prisma.transaction.findMany({
      where: { AND: [scopeWhere, ...dateFilter] },
      include: TRANSACTION_INCLUDE,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    loadDebt && activeSpace
      ? prisma.transaction.findMany({
          where: {
            coupleSpaceId: activeSpace.id,
            type: { in: ["DEBT", "RECEIVABLE"] },
            debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
          },
          select: {
            amount: true,
            counterpartyUserId: true,
            coupleSpaceId: true,
            debtStatus: true,
            id: true,
            isCoupleShared: true,
            linkedTransactionId: true,
            partnerShareAmount: true,
            partnerWalletId: true,
            payerShareAmount: true,
            splitMode: true,
            targetWalletId: true,
            type: true,
            userId: true,
            walletId: true,
          },
        })
      : Promise.resolve<CoupleSummaryTxRow[]>([]),
  ]);

  return {
    activeSpace,
    ownedWallets,
    coupleWallets,
    transactions,
    unsettledObligations,
  };
}

function buildPdfTransactionList(
  transactions: Awaited<ReturnType<typeof fetchExportDataset>>["transactions"]
): PdfReportTransaction[] {
  return transactions.map((tx) => ({
    id: tx.id,
    date: tx.date,
    type: tx.type,
    description: tx.description,
    categoryName: tx.category?.name ?? null,
    walletName: tx.wallet?.name ?? null,
    targetWalletName: tx.targetWallet?.name ?? null,
    partnerWalletName: tx.partnerWallet?.name ?? null,
    amount: tx.amount,
    userId: tx.userId,
    counterpartyUserId: tx.counterpartyUserId,
    counterpartyName: tx.counterpartyName ?? tx.counterpartyUser?.name ?? null,
    debtStatus: tx.debtStatus,
    isCoupleShared: tx.isCoupleShared,
    splitMode: tx.splitMode,
    payerShareAmount: tx.payerShareAmount,
    partnerShareAmount: tx.partnerShareAmount,
  }));
}

export async function GET(request: Request): Promise<Response> {
  const reqStart = performance.now();
  try {
    const authStart = performance.now();
    const { user } = await requireSession(request);
    const authMs = performance.now() - authStart;

    const parsed = parseExportRequest(new URL(request.url));
    const prisma = createPrismaClient(env.DB);

    const dbStart = performance.now();
    const dataset = await fetchExportDataset(prisma, user.id, parsed);
    const dbMs = performance.now() - dbStart;

    const safeLabel = buildSafeExportLabel(parsed.dataScope, parsed.label);
    const renderStart = performance.now();

    if (parsed.format === "pdf") {
      const coupleSummary =
        dataset.activeSpace && parsed.dataScope !== "personal"
          ? buildCoupleReportSummary({
              activeSpace: dataset.activeSpace,
              coupleWallets: dataset.coupleWallets,
              periodTransactions: dataset.transactions,
              unsettledObligations: dataset.unsettledObligations,
            })
          : null;

      const pdfBytes = await generateUangkuPdfReport({
        ownerName: user.name,
        periodLabel: parsed.periodLabel,
        dataScope: parsed.dataScope,
        currentUserId: user.id,
        wallets: collectPdfWallets(
          parsed.dataScope,
          dataset.ownedWallets,
          dataset.coupleWallets
        ),
        coupleSummary,
        transactions: buildPdfTransactionList(dataset.transactions),
      });

      const renderMs = performance.now() - renderStart;
      return new Response(new Uint8Array(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="uangku-laporan-${safeLabel}.pdf"`,
          "Cache-Control": "no-store",
          "Server-Timing": formatServerTimingHeader({
            authMs,
            dbMs,
            renderMs,
            totalMs: performance.now() - reqStart,
          }),
        },
      });
    }

    if (parsed.format === "json") {
      const payload = {
        dataScope: parsed.dataScope,
        ...buildExportJsonPayload({
          scope: parsed.scope,
          label: parsed.label,
          month: parsed.month,
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          transactions: dataset.transactions,
          userId: user.id,
        }),
      };
      const renderMs = performance.now() - renderStart;
      return new Response(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="uangku-ekspor-${safeLabel}.json"`,
          "Cache-Control": "no-store",
          "Server-Timing": formatServerTimingHeader({
            authMs,
            dbMs,
            renderMs,
            totalMs: performance.now() - reqStart,
          }),
        },
      });
    }

    const csv = buildExportCsv(dataset.transactions);
    const renderMs = performance.now() - renderStart;
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="uangku-ekspor-${safeLabel}.csv"`,
        "Cache-Control": "no-store",
        "Server-Timing": formatServerTimingHeader({
          authMs,
          dbMs,
          renderMs,
          totalMs: performance.now() - reqStart,
        }),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
