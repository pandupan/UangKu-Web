import { debtStatusSchema, transactionTypeSchema } from "../api-types";
import { formatD1Timestamp, query, readAll } from "../d1";
import { ApiError } from "../http";
import { monthRange } from "../period";
import { ACTIVE_SPACE_ID, PERSONAL_EXPENSE, PERSONAL_INCOME } from "../sql";
import type { StoredTransaction, TransactionItem } from "./rows";
import {
  NEWEST_FIRST,
  SELECT_TRANSACTIONS,
  TRANSACTION_JOINS,
  toTransactionItem,
  transactionsQuery,
} from "./rows";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

/** Kolom yang ikut dicari. */
const SEARCHED_COLUMNS = [
  "t.description",
  "t.counterpartyName",
  "cu.name",
  "c.name",
  "w.name",
  "tw.name",
  "pw.name",
].join(", ");

export interface TransactionPage {
  nextCursor: string | null;
  totals?: { count: number; expense: number; income: number };
  transactions: TransactionItem[];
}

function encodeCursor(row: StoredTransaction): string {
  return btoa([row.date, row.createdAt, row.id].join("|"));
}

function decodeCursor(cursor: string): string[] {
  try {
    const parts = atob(cursor).split("|");
    if (parts.length === 3) {
      return parts;
    }
  } catch {
    // Bukan base64: ditolak di bawah.
  }
  throw new ApiError(400, "Kursor halaman tidak valid.");
}

function parseLimit(input: string | null): number {
  const limit = Math.trunc(Number(input ?? DEFAULT_LIMIT));
  return limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT;
}

function buildFilters(
  params: URLSearchParams,
  bind: (value: unknown) => string
): string[] {
  const get = (name: string) => params.get(name)?.trim() || null;
  const filters: string[] = [];

  const type = get("type");
  if (type) {
    filters.push(`t."type" = ${bind(transactionTypeSchema.parse(type))}`);
  }
  const walletId = get("walletId");
  if (walletId) {
    filters.push(
      `${bind(walletId)} IN (t."walletId", t."targetWalletId", t."partnerWalletId", t."settlementWalletId")`
    );
  }
  const categoryId = get("categoryId");
  if (categoryId) {
    filters.push(`t."categoryId" = ${bind(categoryId)}`);
  }
  const friendId = get("friendId");
  if (friendId) {
    filters.push(
      `t."userId" = ?1 AND t."counterpartyUserId" = ${bind(friendId)}`
    );
  }
  const debtStatus = get("debtStatus")?.toUpperCase();
  if (debtStatus === "UNSETTLED" || debtStatus === "UNPAID_ALL") {
    filters.push(`t."debtStatus" IN ('UNPAID', 'PENDING_CONFIRMATION')`);
  } else if (debtStatus) {
    filters.push(
      `t."debtStatus" = ${bind(debtStatusSchema.parse(debtStatus))}`
    );
  }
  if (params.get("coupleOnly") === "true" || params.get("coupleOnly") === "1") {
    filters.push(`t."coupleSpaceId" = ${ACTIVE_SPACE_ID}`);
  }
  const month = get("month");
  if (month) {
    const { start, end } = monthRange(month);
    filters.push(
      `t."date" >= ${bind(formatD1Timestamp(start))} AND t."date" < ${bind(formatD1Timestamp(end))}`
    );
  }
  const search = get("search") ?? get("q");
  if (search) {
    filters.push(
      `instr(lower(concat_ws(' ', ${SEARCHED_COLUMNS})), lower(${bind(search)}))`
    );
  }
  return filters;
}

/** Satu catatan yang boleh dilihat: milik sendiri, menyangkut diri sendiri, atau catatan bersama. */
export async function getTransaction(
  db: D1Database,
  userId: string,
  id: string
): Promise<TransactionItem> {
  const { found } = await readAll(db, {
    found: transactionsQuery(
      db,
      `t."id" = ?2 AND (t."userId" = ?1 OR t."counterpartyUserId" = ?1
        OR (t."isCoupleShared" = 1 AND t."coupleSpaceId" = ${ACTIVE_SPACE_ID}))`,
      userId,
      id
    ),
  });
  const [transaction] = found;
  if (!transaction) {
    throw new ApiError(404, "Transaksi tidak ditemukan.");
  }
  return transaction;
}

/**
 * Catatan milik pengguna dan catatan bersama di Ruang Pasangan, terbaru dulu.
 * Ringkasan dihitung untuk seluruh hasil saringan, hanya di halaman pertama.
 */
export async function listTransactions(
  db: D1Database,
  userId: string,
  params: URLSearchParams
): Promise<TransactionPage> {
  const limit = parseLimit(params.get("limit"));
  const cursor = params.get("cursor");
  const values: unknown[] = [userId];
  const bind = (value: unknown) => `?${values.push(value)}`;

  const filters = ["1", ...buildFilters(params, bind)].join(" AND ");
  const filterValues = [...values];
  // Tiap sumber dicari terpisah supaya bisa berhenti di indeksnya sendiri.
  const sources = [
    `t."userId" = ?1`,
    `t."counterpartyUserId" = ?1 AND t."splitMode" = 'EACH_PAYS'`,
    `t."coupleSpaceId" = ${ACTIVE_SPACE_ID} AND t."isCoupleShared" = 1
     AND t."type" IN ('INCOME', 'EXPENSE', 'TRANSFER')`,
  ];
  const afterCursor = cursor
    ? `(t."date", t."createdAt", t."id") < (${decodeCursor(cursor).map(bind).join(", ")})`
    : "1";
  const max = bind(limit + 1);
  const pageIds = sources
    .map(
      (source) => `SELECT "id" FROM (
        SELECT t."id" FROM "Transaction" t ${TRANSACTION_JOINS}
        WHERE ${source} AND ${filters} AND ${afterCursor}
        ORDER BY ${NEWEST_FIRST} LIMIT ${max})`
    )
    .join(" UNION ");

  const page = query(
    db
      .prepare(
        `${SELECT_TRANSACTIONS} WHERE t."id" IN (${pageIds})
         ORDER BY ${NEWEST_FIRST} LIMIT ${max}`
      )
      .bind(...values),
    (rows: StoredTransaction[]) => ({
      transactions: rows.slice(0, limit).map(toTransactionItem),
      nextCursor: rows.length > limit ? encodeCursor(rows[limit - 1]) : null,
    })
  );
  if (cursor) {
    return (await readAll(db, { page })).page;
  }

  const totals = query(
    db
      .prepare(
        `SELECT COALESCE(SUM(${PERSONAL_INCOME}), 0) AS "income",
           COALESCE(SUM(${PERSONAL_EXPENSE}), 0) AS "expense", COUNT(*) AS "count"
         FROM "Transaction" t ${TRANSACTION_JOINS}
         WHERE (${sources.map((source) => `(${source})`).join(" OR ")}) AND ${filters}`
      )
      .bind(...filterValues),
    (rows: NonNullable<TransactionPage["totals"]>[]) => rows[0]
  );
  const result = await readAll(db, { page, totals });
  return { ...result.page, totals: result.totals };
}
