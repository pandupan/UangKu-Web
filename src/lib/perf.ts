import type { WalletDelta } from "./accounting";
import { generateInviteCode, mergeWalletDeltas } from "./accounting";

const INVALID_METRIC_NAME_REGEX = /[^a-zA-Z0-9_.-]/gu;
const UNSAFE_DESC_CHAR_REGEX = /["\r\n]/gu;

export const PRIVATE_NO_STORE = "private, no-store";

/**
 * Minimal public user fields safe for references on transactions, wallets, and couple spaces.
 * Intentionally omits email, emailVerified, recap preferences, and timestamps.
 */
export const SAFE_USER_REF_SELECT = {
  id: true,
  name: true,
  image: true,
} as const;

/**
 * Minimal public friend fields (omits email, emailVerified, and timestamps).
 */
export const SAFE_FRIEND_SELECT = {
  id: true,
  name: true,
  image: true,
  friendCode: true,
} as const;

/**
 * Slim wallet projection for owner-scoped lists (omits timestamps).
 */
export const WALLET_ITEM_SELECT = {
  id: true,
  userId: true,
  coupleSpaceId: true,
  name: true,
  type: true,
  balance: true,
  color: true,
  icon: true,
  isSharedWithPartner: true,
  isArchived: true,
} as const;

/**
 * Slim wallet reference projection for nested relations (omits balance and timestamps).
 */
export const WALLET_REF_SELECT = {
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

/**
 * Slim category projection (omits timestamps).
 */
export const CATEGORY_ITEM_SELECT = {
  id: true,
  userId: true,
  name: true,
  kind: true,
  icon: true,
  color: true,
  isDefault: true,
} as const;

/**
 * Slim budget projection with nested category (omits timestamps).
 */
export const BUDGET_WITH_CATEGORY_SELECT = {
  id: true,
  userId: true,
  categoryId: true,
  month: true,
  limitAmount: true,
  category: { select: CATEGORY_ITEM_SELECT },
} as const;

/**
 * Slim transaction projection matching UI/export contracts while omitting
 * updatedAt, nested wallet balances, category timestamps, and user emails.
 */
export const TRANSACTION_LIST_SELECT = {
  id: true,
  userId: true,
  walletId: true,
  targetWalletId: true,
  partnerWalletId: true,
  categoryId: true,
  coupleSpaceId: true,
  type: true,
  amount: true,
  description: true,
  date: true,
  receiptKey: true,
  isCoupleShared: true,
  splitMode: true,
  payerShareAmount: true,
  partnerShareAmount: true,
  counterpartyName: true,
  counterpartyUserId: true,
  debtStatus: true,
  linkedTransactionId: true,
  settlementWalletId: true,
  settlementProofKey: true,
  settledAt: true,
  createdAt: true,
  wallet: { select: WALLET_REF_SELECT },
  targetWallet: { select: WALLET_REF_SELECT },
  partnerWallet: { select: WALLET_REF_SELECT },
  settlementWallet: { select: WALLET_REF_SELECT },
  category: { select: CATEGORY_ITEM_SELECT },
  user: { select: SAFE_USER_REF_SELECT },
  counterpartyUser: { select: SAFE_USER_REF_SELECT },
} as const;

/**
 * Minimal scalar projection for couple dashboard and PDF summary calculations.
 */
export const COUPLE_SUMMARY_TX_SELECT = {
  id: true,
  userId: true,
  walletId: true,
  targetWalletId: true,
  partnerWalletId: true,
  coupleSpaceId: true,
  isCoupleShared: true,
  type: true,
  amount: true,
  splitMode: true,
  payerShareAmount: true,
  partnerShareAmount: true,
  counterpartyUserId: true,
  debtStatus: true,
  linkedTransactionId: true,
} as const;

function setResponseHeader(
  response: Response,
  name: string,
  value: string
): Response {
  try {
    response.headers.set(name, value);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.set(name, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

/**
 * Marks sensitive financial responses as private and non-cacheable by shared proxies,
 * safely cloning immutable Response headers while preserving Server-Timing and other headers.
 */
export function applyPrivateNoStore(response: Response): Response {
  return setResponseHeader(response, "Cache-Control", PRIVATE_NO_STORE);
}

interface TimingEntry {
  description?: string;
  durationMs: number;
  name: string;
}

/**
 * Formats a Date as Prisma D1's SQLite DateTime ISO text representation (+00:00).
 */
export function formatD1Timestamp(date: Date = new Date()): string {
  return date.toISOString().replace("Z", "+00:00");
}

/**
 * Collects Server-Timing measurements and applies an RFC-compliant header to HTTP responses.
 */
export class ServerTiming {
  private readonly entries: TimingEntry[] = [];

  start(name: string): () => void {
    const startedAt = performance.now();
    let stopped = false;
    return () => {
      if (stopped) {
        return;
      }
      stopped = true;
      this.record(name, performance.now() - startedAt);
    };
  }

  async measure<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const stop = this.start(name);
    try {
      return await fn();
    } finally {
      stop();
    }
  }

  record(name: string, durationMs: number, description?: string): void {
    const safeName =
      name.replace(INVALID_METRIC_NAME_REGEX, "_").trim() || "op";
    const safeDuration =
      Number.isFinite(durationMs) && durationMs > 0
        ? Math.round(durationMs * 10) / 10
        : 0;
    const safeDescription = description
      ?.replace(UNSAFE_DESC_CHAR_REGEX, "")
      .trim();

    this.entries.push({
      name: safeName,
      durationMs: safeDuration,
      ...(safeDescription ? { description: safeDescription } : {}),
    });
  }

  headerValue(): string {
    return this.entries
      .map((entry) => {
        const parts = [entry.name, `dur=${entry.durationMs.toFixed(1)}`];
        if (entry.description) {
          parts.push(`desc="${entry.description}"`);
        }
        return parts.join(";");
      })
      .join(", ");
  }

  apply(response: Response): Response {
    const value = this.headerValue();
    if (!value) {
      return response;
    }

    return setResponseHeader(response, "Server-Timing", value);
  }
}

/**
 * Executes a non-empty list of prepared statements in one atomic D1 batch round-trip.
 */
export async function executeD1Batch<T = unknown>(
  db: D1Database,
  statements: D1PreparedStatement[]
): Promise<D1Result<T>[]> {
  if (statements.length === 0) {
    return [];
  }
  return await db.batch<T>(statements);
}

/**
 * Applies merged wallet balance deltas in one atomic D1 batch round-trip.
 * Returns the number of SQL statements executed (0 if net deltas are empty).
 */
export async function applyWalletDeltasBatchD1(
  db: D1Database,
  deltas: readonly WalletDelta[]
): Promise<number> {
  const merged = mergeWalletDeltas(deltas);
  if (merged.length === 0) {
    return 0;
  }

  const updatedAt = formatD1Timestamp();
  const statements = merged.map(({ walletId, delta }) =>
    db
      .prepare(
        'UPDATE "Wallet" SET "balance" = "balance" + ?, "updatedAt" = ? WHERE "id" = ?'
      )
      .bind(delta, updatedAt, walletId)
  );

  await executeD1Batch(db, statements);
  return statements.length;
}

/**
 * Generates an unambiguous 8-character uppercase friend code using Web Crypto.
 */
export function generateFriendCode(): string {
  return generateInviteCode(8);
}
