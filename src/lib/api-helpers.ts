import { ZodError } from "zod";
import type {
  SplitModeValue,
  TransactionAccountingInput,
  WalletDelta,
  WalletSnapshot,
} from "./accounting";
import {
  calculateCoupleDashboardSummary,
  calculateFullReversalDeltas,
  calculatePatunganSplit,
  formatIDR,
  mergeWalletDeltas,
} from "./accounting";
import type { TransactionUndoSnapshot } from "./api-types";
import { MONTH_PARAM_REGEX } from "./api-types";
import type {
  EmailResultCode,
  EmailRuntimeEnv,
  RecapCategoryItem,
  RecapCoupleSummary,
} from "./email";
import { buildRecapEmail, sendEmail } from "./email";
import type { ServerTiming } from "./perf";
import {
  applyWalletDeltasBatchD1,
  formatD1Timestamp,
  generateFriendCode,
} from "./perf";
import type { AppPrismaClient } from "./prisma";
import type { StorageFolder } from "./storage";
import { getFilePublicUrl } from "./storage";
import { shiftIsoDate } from "./voice";

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/u;
const TRAILING_SLASHES_REGEX = /\/+$/u;
const CSV_FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/u;

export class ApiError extends Error {
  readonly code?: string;
  readonly status: number;

  constructor(
    status: number,
    message: string,
    code?: string,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface AuthenticatedContext {
  session: {
    id: string;
    token: string;
    userId: string;
  };
  user: {
    email: string;
    id: string;
    image?: string | null;
    name: string;
  };
}

export const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  image: true,
} as const;

export const PUBLIC_FRIEND_SELECT = {
  id: true,
  name: true,
  email: true,
  image: true,
  friendCode: true,
} as const;

export const PROFILE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  image: true,
  friendCode: true,
  emailVerified: true,
  emailWeeklyRecap: true,
  emailMonthlyRecap: true,
} as const;

export const PARTNER_WALLET_SAFE_SELECT = {
  id: true,
  userId: true,
  coupleSpaceId: true,
  name: true,
  type: true,
  color: true,
  icon: true,
  isSharedWithPartner: true,
  isArchived: true,
} as const;

export const TRANSACTION_INCLUDE = {
  wallet: true,
  targetWallet: true,
  partnerWallet: { select: PARTNER_WALLET_SAFE_SELECT },
  settlementWallet: true,
  category: true,
  user: { select: PUBLIC_USER_SELECT },
  counterpartyUser: { select: PUBLIC_USER_SELECT },
} as const;

/**
 * Requires an authenticated Better Auth session or throws HTTP 401 ApiError.
 */
export async function requireSession(
  request: Request
): Promise<AuthenticatedContext> {
  const { getSessionFromRequest } = await import("./auth");
  const result = await getSessionFromRequest(request);
  if (!result?.user) {
    throw new ApiError(401, "Silakan login terlebih dahulu.", "UNAUTHORIZED");
  }
  return {
    user: result.user,
    session: result.session,
  };
}

/**
 * Parses a JSON request body safely, throwing 400 ApiError on malformed JSON.
 */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (error) {
    throw new ApiError(400, "Format body JSON tidak valid.", "INVALID_JSON", {
      cause: error,
    });
  }
}

/**
 * Converts thrown errors (ApiError, ZodError, accounting domain Error) into
 * clean JSON HTTP responses.
 */
export function handleApiError(error: unknown): Response {
  if (error instanceof ApiError) {
    return Response.json(
      error.code
        ? { error: error.message, code: error.code }
        : { error: error.message },
      { status: error.status }
    );
  }

  if (error instanceof ZodError) {
    const [firstIssue] = error.issues;
    return Response.json(
      {
        error: firstIssue?.message ?? "Data yang dikirim tidak valid.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 }
    );
  }

  if (error instanceof Error) {
    const isClientError =
      error.message.includes("wajib") ||
      error.message.includes("harus") ||
      error.message.includes("tidak boleh") ||
      error.message.includes("sudah") ||
      error.message.includes("Hanya") ||
      error.message.includes("Format gambar") ||
      error.message.includes("Ukuran gambar") ||
      error.message.includes("tidak cocok") ||
      error.message.includes("tidak ditemukan");

    return Response.json(
      {
        error: isClientError ? error.message : "Terjadi kesalahan pada server.",
      },
      { status: isClientError ? 400 : 500 }
    );
  }

  return Response.json(
    { error: "Terjadi kesalahan pada server." },
    { status: 500 }
  );
}

/**
 * Returns a JSON Response annotated with Server-Timing and private no-store cache headers.
 */
export function withTimingJson(
  data: unknown,
  timing: ServerTiming,
  init?: ResponseInit
): Response {
  const headers = new Headers(init?.headers);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "private, no-store");
  }
  const response = Response.json(data, {
    ...init,
    headers,
  });
  return timing.apply(response);
}

function isD1Database(
  dbOrPrisma: D1Database | AppPrismaClient
): dbOrPrisma is D1Database {
  return (
    typeof (dbOrPrisma as D1Database).batch === "function" &&
    typeof (dbOrPrisma as D1Database).prepare === "function"
  );
}

/**
 * Applies wallet balance deltas to Cloudflare D1 without interactive
 * transactions (ADR 0002). Deduplicates deltas by walletId before updating.
 * Uses a single atomic D1 batch round-trip when passed a D1Database binding.
 */
export async function applyWalletDeltasInD1(
  dbOrPrisma: D1Database | AppPrismaClient,
  deltas: readonly WalletDelta[]
): Promise<WalletDelta[]> {
  const merged = mergeWalletDeltas(deltas);
  if (merged.length === 0) {
    return [];
  }

  if (isD1Database(dbOrPrisma)) {
    await applyWalletDeltasBatchD1(dbOrPrisma, merged);
    return merged;
  }

  await Promise.all(
    merged.map(({ walletId, delta }) =>
      dbOrPrisma.wallet.update({
        where: { id: walletId },
        data: { balance: { increment: delta } },
      })
    )
  );

  return merged;
}

async function assignFriendCodeWithRetry(
  db: D1Database,
  userId: string,
  attempt = 0
): Promise<string> {
  if (attempt >= 5) {
    throw new ApiError(500, "Gagal membuat Kode Teman unik. Coba lagi.");
  }

  const candidate = generateFriendCode();
  try {
    await db
      .prepare(
        'UPDATE "user" SET "friendCode" = ?, "updatedAt" = ? WHERE "id" = ? AND "friendCode" IS NULL'
      )
      .bind(candidate, formatD1Timestamp(), userId)
      .run();
  } catch {
    // Collision on unique friendCode index; retry with a fresh code.
  }

  const refreshed = await db
    .prepare('SELECT "friendCode" FROM "user" WHERE "id" = ? LIMIT 1')
    .bind(userId)
    .first<{ friendCode: string | null }>();

  if (refreshed?.friendCode) {
    return refreshed.friendCode;
  }

  return assignFriendCodeWithRetry(db, userId, attempt + 1);
}

/**
 * Ensures the user has a unique friendCode persisted on the `user` table.
 * Retries on unique constraint collisions and handles concurrent callers safely.
 */
export async function ensureUserFriendCode(
  db: D1Database,
  userId: string
): Promise<string> {
  const existing = await db
    .prepare('SELECT "friendCode" FROM "user" WHERE "id" = ? LIMIT 1')
    .bind(userId)
    .first<{ friendCode: string | null }>();

  if (existing?.friendCode) {
    return existing.friendCode;
  }

  return assignFriendCodeWithRetry(db, userId);
}

export interface FriendBalanceRow {
  amount: number;
  counterpartyUserId: string | null;
  type: "DEBT" | "RECEIVABLE" | string;
}

export interface FriendBalanceSummary {
  debtTotal: number;
  netBalance: number;
  receivableTotal: number;
}

/**
 * Computes per-friend debt/receivable/netBalance totals from unsettled rows.
 * Positive netBalance means the friend owes the current user.
 */
export function computeFriendBalances(
  rows: readonly FriendBalanceRow[],
  friendIds: readonly string[]
): Map<string, FriendBalanceSummary> {
  const allowed = new Set(friendIds);
  const result = new Map<string, FriendBalanceSummary>();
  for (const id of friendIds) {
    result.set(id, { debtTotal: 0, receivableTotal: 0, netBalance: 0 });
  }

  for (const row of rows) {
    if (!(row.counterpartyUserId && allowed.has(row.counterpartyUserId))) {
      continue;
    }
    const entry = result.get(row.counterpartyUserId);
    if (!entry) {
      continue;
    }
    if (row.type === "RECEIVABLE") {
      entry.receivableTotal += row.amount;
    } else if (row.type === "DEBT") {
      entry.debtTotal += row.amount;
    }
    entry.netBalance = entry.receivableTotal - entry.debtTotal;
  }

  return result;
}

/**
 * Builds the atomic D1 batch statements to unlink and delete a CoupleSpace
 * cleanly with zero archive history and zero lost balances/debt records.
 */
export function buildCoupleLeaveStatements(
  db: D1Database,
  params: {
    memberIds: readonly string[];
    nowIso?: string;
    spaceId: string;
  }
): D1PreparedStatement[] {
  const { spaceId, memberIds, nowIso = formatD1Timestamp() } = params;
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        'UPDATE "Wallet" SET "type" = \'CASH\', "isSharedWithPartner" = 0, "coupleSpaceId" = NULL, "updatedAt" = ? WHERE "coupleSpaceId" = ? AND "type" = \'SHARED\''
      )
      .bind(nowIso, spaceId),
    db
      .prepare(
        'UPDATE "Wallet" SET "isSharedWithPartner" = 0, "coupleSpaceId" = NULL, "updatedAt" = ? WHERE "coupleSpaceId" = ?'
      )
      .bind(nowIso, spaceId),
  ];

  if (memberIds.length > 0) {
    const placeholders = memberIds.map(() => "?").join(", ");
    statements.push(
      db
        .prepare(
          `UPDATE "Wallet" SET "isSharedWithPartner" = 0, "updatedAt" = ? WHERE "userId" IN (${placeholders}) AND "isSharedWithPartner" = 1`
        )
        .bind(nowIso, ...memberIds)
    );
  }

  statements.push(
    db
      .prepare(
        'UPDATE "Transaction" SET "counterpartyUserId" = NULL, "linkedTransactionId" = NULL, "counterpartyName" = CASE WHEN "counterpartyName" IS NULL OR "counterpartyName" = \'\' THEN \'Pasangan\' ELSE "counterpartyName" END, "debtStatus" = CASE WHEN "debtStatus" = \'PENDING_CONFIRMATION\' THEN \'UNPAID\' ELSE "debtStatus" END, "settlementWalletId" = CASE WHEN "debtStatus" = \'PENDING_CONFIRMATION\' THEN NULL ELSE "settlementWalletId" END, "coupleSpaceId" = NULL, "isCoupleShared" = 0, "updatedAt" = ? WHERE "coupleSpaceId" = ? AND "type" IN (\'DEBT\', \'RECEIVABLE\') AND "debtStatus" IN (\'UNPAID\', \'PENDING_CONFIRMATION\') AND "counterpartyUserId" IS NOT NULL'
      )
      .bind(nowIso, spaceId),
    db
      .prepare(
        'UPDATE "Transaction" SET "coupleSpaceId" = NULL, "isCoupleShared" = 0, "updatedAt" = ? WHERE "coupleSpaceId" = ?'
      )
      .bind(nowIso, spaceId),
    db
      .prepare('DELETE FROM "CoupleMember" WHERE "coupleSpaceId" = ?')
      .bind(spaceId),
    db.prepare('DELETE FROM "CoupleSpace" WHERE "id" = ?').bind(spaceId)
  );

  return statements;
}

/**
 * Maps API upload folder hints ("receipt" | "settlement" | "avatar" | "wallet")
 * to canonical StorageFolder values.
 */
export function normalizeUploadFolder(input?: string | null): StorageFolder {
  switch (input?.trim().toLowerCase()) {
    case "avatar":
    case "avatars": {
      return "avatars";
    }
    case "settlement":
    case "settlements": {
      return "settlements";
    }
    case "wallet":
    case "wallets": {
      return "wallets";
    }
    default: {
      return "receipts";
    }
  }
}

/**
 * Formats a Date into YYYY-MM-DD in Asia/Jakarta (UTC+7).
 */
export function toWibDateKey(date: Date): string {
  const wibMillis = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMillis).toISOString().slice(0, 10);
}

/**
 * Returns the current YYYY-MM month string in Asia/Jakarta (UTC+7).
 */
export function getCurrentMonthWIB(now = new Date()): string {
  const wibMillis = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMillis).toISOString().slice(0, 7);
}

/**
 * Parses a YYYY-MM month string (defaulting to current WIB month) into UTC
 * [start, end) bounds.
 */
export function parseMonthRange(monthInput?: string | null): {
  end: Date;
  month: string;
  start: Date;
} {
  const month = monthInput?.trim() || getCurrentMonthWIB();
  if (!MONTH_PARAM_REGEX.test(month)) {
    throw new ApiError(400, "Format parameter bulan harus YYYY-MM.");
  }

  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;

  const start = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));

  return { month, start, end };
}

/**
 * Parses a transaction date string (ISO or YYYY-MM-DD) safely into a Date.
 */
export function parseTransactionDate(input?: string | null): Date {
  if (!input) {
    return new Date(`${toWibDateKey(new Date())}T12:00:00.000Z`);
  }
  const trimmed = input.trim();
  if (DATE_ONLY_REGEX.test(trimmed)) {
    return new Date(`${trimmed}T12:00:00.000Z`);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(400, "Format tanggal transaksi tidak valid.");
  }
  return parsed;
}

/**
 * Formats an optional storage key into its public API URL.
 */
export function toFileUrl(key?: string | null): string | null {
  return key ? getFilePublicUrl(key) : null;
}

/**
 * Enriches a transaction record with computed receipt/proof URLs for the UI.
 */
export function serializeTransaction<
  T extends {
    receiptKey?: string | null;
    settlementProofKey?: string | null;
  },
>(tx: T): T & { receiptUrl: string | null; settlementProofUrl: string | null } {
  return {
    ...tx,
    receiptUrl: toFileUrl(tx.receiptKey),
    settlementProofUrl: toFileUrl(tx.settlementProofKey),
  };
}

/**
 * Fetches the user's active CoupleSpace (with members and public user profiles).
 */
export async function getUserActiveCoupleSpace(
  prisma: AppPrismaClient,
  userId: string
) {
  const membership = await prisma.coupleMember.findFirst({
    where: {
      userId,
      coupleSpace: { status: "ACTIVE" },
    },
    include: {
      coupleSpace: {
        include: {
          members: {
            include: { user: { select: PUBLIC_USER_SELECT } },
            orderBy: { joinedAt: "asc" },
          },
        },
      },
    },
  });

  if (!membership) {
    return null;
  }

  const space = membership.coupleSpace;
  const partnerMember =
    space.members.find((member) => member.userId !== userId) ?? null;

  return {
    ...space,
    partner: partnerMember?.user ?? null,
    partnerMember,
  };
}

/**
 * Fetches active CoupleSpaces that the user belongs to (kept exported for
 * callers expecting an array shape after couple archive removal).
 */
export async function getUserAllCoupleSpaces(
  prisma: AppPrismaClient,
  userId: string
) {
  const memberships = await prisma.coupleMember.findMany({
    where: {
      userId,
      coupleSpace: { status: "ACTIVE" },
    },
    include: {
      coupleSpace: {
        include: {
          members: {
            include: { user: { select: PUBLIC_USER_SELECT } },
            orderBy: { joinedAt: "asc" },
          },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });

  return memberships.map((membership) => membership.coupleSpace);
}

/**
 * Formats a human-readable Bahasa Indonesia net couple debt summary.
 */
export function formatNetDebtText(
  netDebt: {
    creditorUserId: string | null;
    debtorUserId: string | null;
    netAmount: number;
  },
  memberNames: ReadonlyMap<string, string>
): string {
  if (
    netDebt.netAmount <= 0 ||
    !netDebt.debtorUserId ||
    !netDebt.creditorUserId
  ) {
    return "Sudah impas!";
  }

  const debtorName = memberNames.get(netDebt.debtorUserId) ?? "Pasangan";
  const creditorName = memberNames.get(netDebt.creditorUserId) ?? "Pasangan";
  return `${debtorName} berhutang ${formatIDR(netDebt.netAmount)} ke ${creditorName}`;
}

/**
 * Checks whether a user can read/write a wallet for transactions or edits.
 */
export async function assertWalletUsableByUser(
  prisma: AppPrismaClient,
  walletId: string,
  userId: string,
  activeCoupleSpaceId: string | null
) {
  const wallet = await prisma.wallet.findUnique({
    where: { id: walletId },
    include: { coupleSpace: true },
  });

  if (!wallet || wallet.isArchived) {
    throw new ApiError(404, "Dompet tidak ditemukan atau sudah diarsipkan.");
  }

  if (wallet.coupleSpace && wallet.coupleSpace.status === "ARCHIVED") {
    throw new ApiError(
      403,
      "Dompet pada Arsip Ruang Pasangan bersifat baca-saja."
    );
  }

  const isOwner = wallet.userId === userId;
  const isSharedMember =
    wallet.type === "SHARED" &&
    wallet.coupleSpaceId !== null &&
    wallet.coupleSpaceId === activeCoupleSpaceId;

  if (!(isOwner || isSharedMember)) {
    throw new ApiError(403, "Kamu tidak memiliki akses ke Dompet ini.");
  }

  return wallet;
}

/**
 * Checks whether two users have an ACCEPTED friendship in either direction.
 */
export async function isAcceptedFriendship(
  prisma: AppPrismaClient,
  userA: string,
  userB: string
): Promise<boolean> {
  if (!(userA && userB) || userA === userB) {
    return false;
  }

  const friendship = await prisma.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [
        { userId: userA, friendUserId: userB },
        { userId: userB, friendUserId: userA },
      ],
    },
    select: { id: true },
  });

  return Boolean(friendship);
}

/**
 * Serializes a Prisma transaction row into an exact snapshot payload for
 * idempotent undo/restore via `POST /api/transactions/restore`.
 */
export function toTransactionUndoSnapshot(record: {
  amount: number;
  categoryId: string | null;
  counterpartyName: string | null;
  counterpartyUserId: string | null;
  coupleSpaceId: string | null;
  date: Date | string;
  debtStatus: "UNPAID" | "PENDING_CONFIRMATION" | "SETTLED" | null;
  description: string;
  id: string;
  isCoupleShared: boolean;
  linkedTransactionId: string | null;
  partnerShareAmount: number | null;
  partnerWalletId: string | null;
  payerShareAmount: number | null;
  receiptKey: string | null;
  settledAt: Date | string | null;
  settlementProofKey: string | null;
  settlementWalletId: string | null;
  splitMode: SplitModeValue | null;
  targetWalletId: string | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
  userId: string;
  walletId: string | null;
}): TransactionUndoSnapshot {
  const isoDate =
    record.date instanceof Date
      ? record.date.toISOString()
      : new Date(record.date).toISOString();
  let isoSettledAt: string | null = null;
  if (record.settledAt) {
    isoSettledAt =
      record.settledAt instanceof Date
        ? record.settledAt.toISOString()
        : new Date(record.settledAt).toISOString();
  }

  return {
    id: record.id,
    userId: record.userId,
    walletId: record.walletId,
    targetWalletId: record.targetWalletId,
    partnerWalletId: record.partnerWalletId,
    categoryId: record.categoryId,
    coupleSpaceId: record.coupleSpaceId,
    type: record.type,
    amount: record.amount,
    description: record.description,
    date: isoDate,
    receiptKey: record.receiptKey,
    isCoupleShared: record.isCoupleShared,
    splitMode: record.splitMode,
    payerShareAmount: record.payerShareAmount,
    partnerShareAmount: record.partnerShareAmount,
    counterpartyName: record.counterpartyName,
    counterpartyUserId: record.counterpartyUserId,
    debtStatus: record.debtStatus,
    linkedTransactionId: record.linkedTransactionId,
    settlementWalletId: record.settlementWalletId,
    settlementProofKey: record.settlementProofKey,
    settledAt: isoSettledAt,
  };
}

/**
 * Computes reversal wallet deltas for a stored transaction row.
 * Direct couple/friend RECEIVABLE rows store both `walletId` (the lender's
 * funded wallet) and `linkedTransactionId` (the mirrored DEBT row), so we
 * clear `linkedTransactionId` only when computing their wallet reversal
 * (Patungan-derived and mirrored RECEIVABLE rows keep `walletId: null`).
 */
export function calculateRecordReversalDeltas(
  record: TransactionAccountingInput
): WalletDelta[] {
  const isDirectFundedReceivable =
    record.type === "RECEIVABLE" &&
    Boolean(record.walletId) &&
    Boolean(record.linkedTransactionId);

  return calculateFullReversalDeltas(
    isDirectFundedReceivable ? { ...record, linkedTransactionId: null } : record
  );
}

/**
 * Finds the mirrored partner/friend DEBT <-> RECEIVABLE transaction for two-way
 * Konfirmasi Pelunasan (supports Patungan split children, direct couple loans,
 * and accepted Friend loans even when `coupleSpaceId === null`).
 */
export async function findPairedPartnerTransaction(
  prisma: AppPrismaClient,
  tx: {
    counterpartyUserId: string | null;
    id: string;
    linkedTransactionId: string | null;
    type: string;
    userId: string;
  }
) {
  if (tx.type !== "DEBT" && tx.type !== "RECEIVABLE") {
    return null;
  }
  if (!(tx.linkedTransactionId || tx.counterpartyUserId)) {
    return null;
  }

  const oppositeType = tx.type === "DEBT" ? "RECEIVABLE" : "DEBT";
  const counterpartyFilter = tx.counterpartyUserId
    ? { userId: tx.counterpartyUserId }
    : {};

  if (tx.linkedTransactionId) {
    const directMatch = await prisma.transaction.findFirst({
      where: {
        id: tx.linkedTransactionId,
        type: oppositeType,
        ...counterpartyFilter,
      },
      include: TRANSACTION_INCLUDE,
    });
    if (directMatch) {
      return directMatch;
    }

    const siblingMatch = await prisma.transaction.findFirst({
      where: {
        linkedTransactionId: tx.linkedTransactionId,
        type: oppositeType,
        id: { not: tx.id },
        ...counterpartyFilter,
      },
      include: TRANSACTION_INCLUDE,
    });
    if (siblingMatch) {
      return siblingMatch;
    }
  }

  return prisma.transaction.findFirst({
    where: {
      linkedTransactionId: tx.id,
      type: oppositeType,
      ...counterpartyFilter,
    },
    include: TRANSACTION_INCLUDE,
  });
}

export interface SafePartnerWalletOption {
  icon: string;
  id: string;
  isSharedWithPartner: boolean;
  name: string;
  type: "CASH" | "BANK" | "EWALLET" | "INVESTMENT" | "SHARED";
}

/**
 * Returns non-archived wallets owned by a couple partner without exposing
 * private balances, prioritized by `isSharedWithPartner` so index 0 matches
 * the default auto-selected wallet for `EACH_PAYS`.
 */
export async function getPartnerWalletsForCouple(
  prisma: AppPrismaClient,
  partnerUserId: string
): Promise<SafePartnerWalletOption[]> {
  const personalWallets = await prisma.wallet.findMany({
    where: {
      userId: partnerUserId,
      isArchived: false,
      type: { not: "SHARED" },
    },
    orderBy: [{ isSharedWithPartner: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      icon: true,
      type: true,
      isSharedWithPartner: true,
    },
  });

  if (personalWallets.length > 0) {
    return personalWallets;
  }

  return prisma.wallet.findMany({
    where: {
      userId: partnerUserId,
      isArchived: false,
    },
    orderBy: [{ isSharedWithPartner: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      icon: true,
      type: true,
      isSharedWithPartner: true,
    },
  });
}

/**
 * Resolves and validates the partner wallet to deduct for `EACH_PAYS`.
 * Auto-selects the partner's first shared/active wallet when omitted.
 */
export async function resolvePartnerWalletForEachPays(
  prisma: AppPrismaClient,
  partnerUserId: string,
  coupleSpaceId: string,
  requestedPartnerWalletId?: string | null
): Promise<string> {
  if (requestedPartnerWalletId) {
    const wallet = await prisma.wallet.findUnique({
      where: { id: requestedPartnerWalletId },
      include: { coupleSpace: true },
    });

    if (!wallet || wallet.isArchived) {
      throw new ApiError(
        404,
        "Dompet pasangan tidak ditemukan atau sudah diarsipkan."
      );
    }

    if (wallet.coupleSpace?.status === "ARCHIVED") {
      throw new ApiError(
        403,
        "Dompet pada Arsip Ruang Pasangan bersifat baca-saja."
      );
    }

    const belongsToPartner = wallet.userId === partnerUserId;
    const isSpaceSharedWallet =
      wallet.type === "SHARED" && wallet.coupleSpaceId === coupleSpaceId;

    if (!(belongsToPartner || isSpaceSharedWallet)) {
      throw new ApiError(
        403,
        "Dompet pasangan yang dipilih bukan milik pasangan di Ruang Pasangan aktif."
      );
    }

    return wallet.id;
  }

  const [firstWallet] = await getPartnerWalletsForCouple(prisma, partnerUserId);
  if (!firstWallet) {
    throw new ApiError(
      400,
      "Pasangan belum memiliki Dompet aktif yang dapat dipotong."
    );
  }
  return firstWallet.id;
}

// ============================================================================
// Data Export Helpers (CSV & JSON)
// ============================================================================

export type ExportScope = "month" | "range" | "all";
export type ExportFormat = "csv" | "json";

export interface ParsedExportQuery {
  end: Date | null;
  endDate: string | null;
  format: ExportFormat;
  label: string;
  month: string | null;
  scope: ExportScope;
  start: Date | null;
  startDate: string | null;
}

export interface ExportableTransaction {
  amount: number;
  category?: { name: string } | null;
  counterpartyName?: string | null;
  counterpartyUser?: { name: string } | null;
  counterpartyUserId?: string | null;
  date: Date | string;
  debtStatus?: "UNPAID" | "PENDING_CONFIRMATION" | "SETTLED" | null;
  description: string;
  id: string;
  isCoupleShared: boolean;
  partnerShareAmount?: number | null;
  partnerWallet?: { name: string } | null;
  payerShareAmount?: number | null;
  receiptKey?: string | null;
  settlementProofKey?: string | null;
  splitMode?: "NONE" | "EQUAL" | "CUSTOM" | "EACH_PAYS" | null;
  targetWallet?: { name: string } | null;
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "DEBT" | "RECEIVABLE";
  userId: string;
  wallet?: { name: string } | null;
}

const EXPORT_CSV_HEADERS = [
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
] as const;

const TX_TYPE_LABELS: Readonly<Record<ExportableTransaction["type"], string>> =
  {
    INCOME: "Pemasukan",
    EXPENSE: "Pengeluaran",
    TRANSFER: "Transfer",
    DEBT: "Hutang",
    RECEIVABLE: "Piutang",
  };

const DEBT_STATUS_LABELS: Readonly<
  Record<NonNullable<ExportableTransaction["debtStatus"]>, string>
> = {
  UNPAID: "Belum Lunas",
  PENDING_CONFIRMATION: "Menunggu Konfirmasi",
  SETTLED: "Lunas",
};

function parseValidDateOnly(value: string | null, label: string): string {
  const trimmed = value?.trim() ?? "";
  if (!DATE_ONLY_REGEX.test(trimmed)) {
    throw new ApiError(400, `${label} harus berformat YYYY-MM-DD.`);
  }
  const [y, m, d] = trimmed.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new ApiError(400, `${label} bukan tanggal kalender yang valid.`);
  }
  return trimmed;
}

/**
 * Parses and validates query parameters for `GET /api/export`.
 */
export function parseExportQuery(url: URL): ParsedExportQuery {
  const params = url.searchParams;
  const rawScope = (params.get("scope")?.trim().toLowerCase() ||
    "month") as ExportScope;
  const rawFormat = (params.get("format")?.trim().toLowerCase() ||
    "csv") as ExportFormat;

  if (rawScope !== "month" && rawScope !== "range" && rawScope !== "all") {
    throw new ApiError(
      400,
      "Parameter scope harus bernilai month, range, atau all."
    );
  }

  if (rawFormat !== "csv" && rawFormat !== "json") {
    throw new ApiError(400, "Parameter format harus bernilai csv atau json.");
  }

  if (rawScope === "all") {
    return {
      scope: "all",
      format: rawFormat,
      label: "semua",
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
      label: range.month,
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
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(Date.UTC(endY, endM - 1, endD + 1, 0, 0, 0, 0));

  return {
    scope: "range",
    format: rawFormat,
    label: `${startDate}-sd-${endDate}`,
    month: null,
    startDate,
    endDate,
    start,
    end,
  };
}

/**
 * Escapes a single CSV cell per RFC 4180.
 */
export function escapeCsvCell(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }
  const raw = String(value);
  const str =
    typeof value === "string" && CSV_FORMULA_PREFIX_REGEX.test(raw)
      ? `'${raw}`
      : raw;
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function formatCoupleModeLabel(tx: ExportableTransaction): string {
  switch (tx.splitMode) {
    case "EACH_PAYS":
      return "Bayar Masing-Masing";
    case "EQUAL":
      return "Patungan 50/50";
    case "CUSTOM":
      return "Patungan Kustom";
    default:
      return tx.isCoupleShared ? "Bersama" : "";
  }
}

function resolveExportTargetWalletName(tx: ExportableTransaction): string {
  if (tx.type === "TRANSFER") {
    return tx.targetWallet?.name ?? "";
  }
  if (tx.splitMode === "EACH_PAYS") {
    return tx.partnerWallet?.name ?? "";
  }
  return "";
}

function resolveExportExpenseForUser(
  tx: ExportableTransaction,
  userId: string
): number {
  if (tx.splitMode === "EACH_PAYS") {
    if (tx.userId === userId) {
      return tx.payerShareAmount ?? Math.ceil(tx.amount / 2);
    }
    if (tx.counterpartyUserId === userId) {
      return tx.partnerShareAmount ?? Math.floor(tx.amount / 2);
    }
    return 0;
  }
  return tx.userId === userId ? tx.amount : 0;
}

/**
 * Generates a UTF-8 BOM CSV string of transactions for Excel and Google Sheets.
 */
export function buildExportCsv(
  transactions: readonly ExportableTransaction[]
): string {
  const lines: string[] = [EXPORT_CSV_HEADERS.join(",")];

  for (const tx of transactions) {
    const dateObj = tx.date instanceof Date ? tx.date : new Date(tx.date);
    const dateKey = Number.isNaN(dateObj.getTime())
      ? ""
      : toWibDateKey(dateObj);
    const targetWalletName = resolveExportTargetWalletName(tx);
    const counterparty = tx.counterpartyName || tx.counterpartyUser?.name || "";
    const debtStatusLabel = tx.debtStatus
      ? (DEBT_STATUS_LABELS[tx.debtStatus] ?? "")
      : "";

    const row = [
      dateKey,
      TX_TYPE_LABELS[tx.type] ?? tx.type,
      tx.description,
      tx.category?.name ?? "",
      tx.wallet?.name ?? "",
      targetWalletName,
      String(tx.amount),
      formatCoupleModeLabel(tx),
      counterparty,
      debtStatusLabel,
    ].map((cell) => escapeCsvCell(cell));

    lines.push(row.join(","));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

/**
 * Generates the structured JSON export payload with summary totals.
 */
export function buildExportJsonPayload<
  T extends ExportableTransaction,
>(params: {
  endDate: string | null;
  exportedAt?: string;
  label: string;
  month: string | null;
  scope: ExportScope;
  startDate: string | null;
  transactions: readonly T[];
  userId: string;
}) {
  const {
    endDate,
    exportedAt = new Date().toISOString(),
    label,
    month,
    scope,
    startDate,
    transactions,
    userId,
  } = params;

  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of transactions) {
    if (tx.type === "INCOME" && tx.userId === userId) {
      totalIncome += tx.amount;
    } else if (tx.type === "EXPENSE") {
      totalExpense += resolveExportExpenseForUser(tx, userId);
    }
  }

  return {
    exportedAt,
    scope,
    label,
    range: {
      month,
      startDate,
      endDate,
    },
    summary: {
      totalIncome,
      totalExpense,
      netCashflow: totalIncome - totalExpense,
      count: transactions.length,
    },
    transactions: transactions.map((tx) => serializeTransaction(tx)),
  };
}

// ============================================================================
// Weekly & Monthly Email Recap Computation & Cron Dispatcher
// ============================================================================

export type RecapPeriod = "weekly" | "monthly";

const RECAP_FULL_MONTHS_ID = [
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

const RECAP_SHORT_MONTHS_ID = [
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

function formatShortIndonesianDate(isoYmd: string): string {
  const [year, monthStr, dayStr] = isoYmd.split("-");
  const monthIdx = Number(monthStr) - 1;
  const day = Number(dayStr);
  const shortMonth = RECAP_SHORT_MONTHS_ID[monthIdx] ?? monthStr;
  return `${day} ${shortMonth} ${year}`;
}

export function resolveRecapWindow(period: RecapPeriod, now = new Date()) {
  if (period === "monthly") {
    const range = parseMonthRange(getCurrentMonthWIB(now));
    const [yearStr, monthStr] = range.month.split("-");
    const monthName = RECAP_FULL_MONTHS_ID[Number(monthStr) - 1] ?? monthStr;
    return {
      start: range.start,
      end: range.end,
      periodLabel: `Rekap Bulanan (${monthName} ${yearStr})`,
    };
  }

  const todayWib = toWibDateKey(now);
  const startKey = shiftIsoDate(todayWib, -6);
  const tomorrowKey = shiftIsoDate(todayWib, 1);

  return {
    start: new Date(`${startKey}T00:00:00.000+07:00`),
    end: new Date(`${tomorrowKey}T00:00:00.000+07:00`),
    periodLabel: `Rekap Mingguan (${formatShortIndonesianDate(startKey)} - ${formatShortIndonesianDate(todayWib)})`,
  };
}

function resolvePersonalExpenseForRecap(
  tx: {
    amount: number;
    counterpartyUserId: string | null;
    partnerShareAmount: number | null;
    payerShareAmount: number | null;
    splitMode: SplitModeValue | null;
    userId: string;
  },
  userId: string
): number {
  if (tx.splitMode === "EACH_PAYS") {
    const shares = calculatePatunganSplit(
      tx.amount,
      "EACH_PAYS",
      tx.payerShareAmount,
      tx.partnerShareAmount
    );
    if (tx.userId === userId) {
      return shares.payerShareAmount;
    }
    if (tx.counterpartyUserId === userId) {
      return shares.partnerShareAmount;
    }
    return 0;
  }
  return tx.userId === userId ? tx.amount : 0;
}

async function computeCoupleRecapSummary(
  prisma: AppPrismaClient,
  activeSpace: NonNullable<
    Awaited<ReturnType<typeof getUserActiveCoupleSpace>>
  >,
  range: { end: Date; start: Date }
): Promise<RecapCoupleSummary> {
  const memberIds = activeSpace.members.map((member) => member.userId);
  const memberNames = new Map<string, string>(
    activeSpace.members.map((member) => [member.userId, member.user.name])
  );

  const wallets = await prisma.wallet.findMany({
    where: {
      isArchived: false,
      OR: [
        { coupleSpaceId: activeSpace.id },
        { userId: { in: memberIds }, isSharedWithPartner: true },
      ],
    },
  });

  const sharedWalletIds = wallets.map((wallet) => wallet.id);

  const [periodTxs, unsettledObligations] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        date: { gte: range.start, lt: range.end },
        type: { in: ["INCOME", "EXPENSE"] },
        OR: [
          { coupleSpaceId: activeSpace.id },
          ...(sharedWalletIds.length > 0
            ? [{ walletId: { in: sharedWalletIds } }]
            : []),
        ],
      },
    }),
    prisma.transaction.findMany({
      where: {
        coupleSpaceId: activeSpace.id,
        type: { in: ["DEBT", "RECEIVABLE"] },
        debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
      },
    }),
  ]);

  const txMap = new Map<string, (typeof periodTxs)[number]>();
  for (const tx of periodTxs) {
    txMap.set(tx.id, tx);
  }
  for (const tx of unsettledObligations) {
    txMap.set(tx.id, tx);
  }

  const walletSnapshots: WalletSnapshot[] = wallets.map((wallet) => ({
    id: wallet.id,
    userId: wallet.userId,
    coupleSpaceId: wallet.coupleSpaceId,
    type: wallet.type,
    balance: wallet.balance,
    isSharedWithPartner: wallet.isSharedWithPartner,
    isArchived: wallet.isArchived,
  }));

  const summary = calculateCoupleDashboardSummary({
    coupleSpaceId: activeSpace.id,
    memberIds,
    wallets: walletSnapshots,
    transactions: Array.from(txMap.values()).map((tx) => ({
      userId: tx.userId,
      walletId: tx.walletId,
      targetWalletId: tx.targetWalletId,
      partnerWalletId: tx.partnerWalletId,
      coupleSpaceId: tx.coupleSpaceId,
      isCoupleShared: tx.isCoupleShared,
      type: tx.type,
      amount: tx.amount,
      splitMode: tx.splitMode,
      payerShareAmount: tx.payerShareAmount,
      partnerShareAmount: tx.partnerShareAmount,
      counterpartyUserId: tx.counterpartyUserId,
      debtStatus: tx.debtStatus,
      linkedTransactionId: tx.linkedTransactionId,
    })),
  });

  return {
    spaceName: activeSpace.name,
    totalSharedBalance: summary.totalSharedBalance,
    totalSharedExpense: summary.totalSharedExpense,
    netDebtText: formatNetDebtText(summary.netDebt, memberNames),
  };
}

export interface UserRecapResult {
  code?: EmailResultCode;
  error?: string;
  preview: {
    coupleSummary?: RecapCoupleSummary;
    netCashflow: number;
    periodLabel: string;
    topCategories: RecapCategoryItem[];
    totalExpense: number;
    totalIncome: number;
  };
  provider: "cloudflare" | "resend" | "noop" | "none";
  sent: boolean;
  skipped?: boolean;
}

function aggregatePersonalRecap(
  periodTransactions: ReadonlyArray<{
    amount: number;
    category?: { name: string } | null;
    counterpartyUserId: string | null;
    partnerShareAmount: number | null;
    payerShareAmount: number | null;
    splitMode: SplitModeValue | null;
    type: string;
    userId: string;
  }>,
  userId: string
): {
  netCashflow: number;
  topCategories: RecapCategoryItem[];
  totalExpense: number;
  totalIncome: number;
} {
  let totalIncome = 0;
  let totalExpense = 0;
  const categoryTotals = new Map<string, { amount: number; name: string }>();

  for (const tx of periodTransactions) {
    if (tx.type === "INCOME" && tx.userId === userId) {
      totalIncome += tx.amount;
      continue;
    }
    if (tx.type !== "EXPENSE") {
      continue;
    }
    const effectiveAmount = resolvePersonalExpenseForRecap(tx, userId);
    if (effectiveAmount <= 0) {
      continue;
    }
    totalExpense += effectiveAmount;
    const catName = tx.category?.name ?? "Tanpa Kategori";
    const current = categoryTotals.get(catName) ?? {
      name: catName,
      amount: 0,
    };
    current.amount += effectiveAmount;
    categoryTotals.set(catName, current);
  }

  const topCategories: RecapCategoryItem[] = Array.from(categoryTotals.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((item) => ({
      name: item.name,
      amount: item.amount,
      percentage:
        totalExpense > 0 ? Math.round((item.amount / totalExpense) * 100) : 0,
    }));

  return {
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    topCategories,
  };
}

/**
 * Computes a user's real weekly or monthly financial summary (personal + couple)
 * and dispatches the formatted Indonesian recap email.
 */
export async function computeAndSendUserRecap(params: {
  appOrigin: string;
  now?: Date;
  period: RecapPeriod;
  prisma: AppPrismaClient;
  runtimeEnv: EmailRuntimeEnv;
  skipIfEmpty?: boolean;
  userId: string;
}): Promise<UserRecapResult> {
  const {
    appOrigin,
    now = new Date(),
    period,
    prisma,
    runtimeEnv,
    skipIfEmpty = false,
    userId,
  } = params;
  const { start, end, periodLabel } = resolveRecapWindow(period, now);

  const [profile, periodTransactions, activeSpace] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: PROFILE_USER_SELECT,
    }),
    prisma.transaction.findMany({
      where: {
        AND: [
          {
            OR: [
              { userId },
              {
                counterpartyUserId: userId,
                splitMode: "EACH_PAYS" as const,
              },
            ],
          },
          { date: { gte: start, lt: end } },
          { type: { in: ["INCOME", "EXPENSE"] } },
        ],
      },
      include: { category: true },
    }),
    getUserActiveCoupleSpace(prisma, userId),
  ]);

  if (!profile) {
    throw new ApiError(404, "Profil pengguna tidak ditemukan.");
  }

  const { totalIncome, totalExpense, netCashflow, topCategories } =
    aggregatePersonalRecap(periodTransactions, userId);

  const coupleSummary = activeSpace
    ? await computeCoupleRecapSummary(prisma, activeSpace, { start, end })
    : null;

  const preview = {
    periodLabel,
    totalIncome,
    totalExpense,
    netCashflow,
    topCategories,
    ...(coupleSummary ? { coupleSummary } : {}),
  };

  const hasActivity =
    totalIncome > 0 ||
    totalExpense > 0 ||
    (coupleSummary !== null && coupleSummary.totalSharedExpense > 0);

  if (skipIfEmpty && !hasActivity) {
    return {
      sent: false,
      skipped: true,
      code: "SKIPPED_EMPTY",
      provider: "none",
      preview,
    };
  }

  const normalizedOrigin = appOrigin.replace(TRAILING_SLASHES_REGEX, "");
  const emailMessage = buildRecapEmail({
    name: profile.name,
    periodLabel,
    totalIncome,
    totalExpense,
    netCashflow,
    topCategories,
    coupleSummary,
    appUrl: `${normalizedOrigin}/dashboard`,
  });

  const sendResult = await sendEmail(runtimeEnv, {
    to: profile.email,
    ...emailMessage,
  });

  return {
    sent: sendResult.ok,
    ...(sendResult.skipped ? { skipped: true } : {}),
    ...(sendResult.code ? { code: sendResult.code } : {}),
    provider: sendResult.provider,
    preview,
    ...(sendResult.error ? { error: sendResult.error } : {}),
  };
}

/**
 * Dispatches scheduled weekly or monthly recap emails to all opted-in users.
 * Skips idle periods and non-deliverable test addresses to protect quota.
 * Invoked by Cloudflare Cron Triggers via `worker/index.ts`.
 */
export async function dispatchScheduledRecaps(params: {
  appOrigin: string;
  now?: Date;
  period: RecapPeriod;
  prisma: AppPrismaClient;
  runtimeEnv: EmailRuntimeEnv;
}): Promise<{
  failedCount: number;
  period: RecapPeriod;
  sentCount: number;
  skippedCount: number;
  totalEligible: number;
}> {
  const { appOrigin, now = new Date(), period, prisma, runtimeEnv } = params;

  const optedInUsers = await prisma.user.findMany({
    where:
      period === "monthly"
        ? { emailMonthlyRecap: true }
        : { emailWeeklyRecap: true },
    select: { id: true },
  });

  const summary = await optedInUsers.reduce<
    Promise<{ failedCount: number; sentCount: number; skippedCount: number }>
  >(
    async (accPromise, recipient) => {
      const acc = await accPromise;
      try {
        const result = await computeAndSendUserRecap({
          prisma,
          runtimeEnv,
          userId: recipient.id,
          period,
          appOrigin,
          now,
          skipIfEmpty: true,
        });
        if (result.sent) {
          return {
            sentCount: acc.sentCount + 1,
            skippedCount: acc.skippedCount,
            failedCount: acc.failedCount,
          };
        }
        if (result.skipped) {
          return {
            sentCount: acc.sentCount,
            skippedCount: acc.skippedCount + 1,
            failedCount: acc.failedCount,
          };
        }
        return {
          sentCount: acc.sentCount,
          skippedCount: acc.skippedCount,
          failedCount: acc.failedCount + 1,
        };
      } catch {
        return {
          sentCount: acc.sentCount,
          skippedCount: acc.skippedCount,
          failedCount: acc.failedCount + 1,
        };
      }
    },
    Promise.resolve({ sentCount: 0, skippedCount: 0, failedCount: 0 })
  );

  return {
    period,
    totalEligible: optedInUsers.length,
    sentCount: summary.sentCount,
    skippedCount: summary.skippedCount,
    failedCount: summary.failedCount,
  };
}
