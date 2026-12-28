import type { WalletDelta } from "./accounting";
import { generateInviteCode, mergeWalletDeltas } from "./accounting";

const INVALID_METRIC_NAME_REGEX = /[^a-zA-Z0-9_.-]/gu;
const UNSAFE_DESC_CHAR_REGEX = /["\r\n]/gu;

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

    try {
      response.headers.set("Server-Timing", value);
      return response;
    } catch {
      const headers = new Headers(response.headers);
      headers.set("Server-Timing", value);
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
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
