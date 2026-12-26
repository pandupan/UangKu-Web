import { ZodError } from "zod";
import type { WalletDelta } from "./accounting";
import { formatIDR, mergeWalletDeltas } from "./accounting";
import { MONTH_PARAM_REGEX } from "./api-types";
import type { AppPrismaClient } from "./prisma";
import type { StorageFolder } from "./storage";
import { getFilePublicUrl } from "./storage";

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/u;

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

export const TRANSACTION_INCLUDE = {
  wallet: true,
  targetWallet: true,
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
      { error: error.message },
      { status: isClientError ? 400 : 500 }
    );
  }

  return Response.json(
    { error: "Terjadi kesalahan pada server." },
    { status: 500 }
  );
}

/**
 * Applies wallet balance deltas to Cloudflare D1 without interactive
 * transactions (ADR 0002). Deduplicates deltas by walletId before updating.
 */
export async function applyWalletDeltasInD1(
  prisma: AppPrismaClient,
  deltas: readonly WalletDelta[]
): Promise<WalletDelta[]> {
  const merged = mergeWalletDeltas(deltas);
  if (merged.length === 0) {
    return [];
  }

  await Promise.all(
    merged.map(({ walletId, delta }) =>
      prisma.wallet.update({
        where: { id: walletId },
        data: { balance: { increment: delta } },
      })
    )
  );

  return merged;
}

/**
 * Maps API upload folder hints ("receipt" | "settlement" | "avatar") to
 * canonical StorageFolder values.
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
    default: {
      return "receipts";
    }
  }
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
    return new Date();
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
 * Fetches all CoupleSpaces (both ACTIVE and ARCHIVED) that the user belongs to.
 */
export async function getUserAllCoupleSpaces(
  prisma: AppPrismaClient,
  userId: string
) {
  const memberships = await prisma.coupleMember.findMany({
    where: { userId },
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
 * Finds the mirrored partner DEBT <-> RECEIVABLE transaction for two-way
 * Konfirmasi Pelunasan (supports both Patungan split children and direct
 * partner-to-partner loans).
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
  const oppositeType = tx.type === "DEBT" ? "RECEIVABLE" : "DEBT";

  if (tx.linkedTransactionId) {
    const directMatch = await prisma.transaction.findFirst({
      where: {
        id: tx.linkedTransactionId,
        type: oppositeType,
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
        ...(tx.counterpartyUserId ? { userId: tx.counterpartyUserId } : {}),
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
    },
    include: TRANSACTION_INCLUDE,
  });
}
