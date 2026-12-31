import type {
  DebtStatusValue,
  SplitModeValue,
  TransactionTypeValue,
} from "../accounting";
import type { CategoryItem, UserRef, WalletRef } from "../columns";
import { categoryJson, userRefJson, walletRefJson } from "../columns";
import type { Query } from "../d1";
import { query, toIsoString } from "../d1";
import { getFilePublicUrl } from "../storage";

/** Satu baris tabel Transaction apa adanya. Waktu berupa teks tersimpan. */
export interface StoredTransaction {
  amount: number;
  categoryId: string | null;
  counterpartyName: string | null;
  counterpartyUserId: string | null;
  coupleSpaceId: string | null;
  createdAt: string;
  date: string;
  debtStatus: DebtStatusValue | null;
  description: string;
  id: string;
  isCoupleShared: boolean;
  linkedTransactionId: string | null;
  partnerShareAmount: number | null;
  partnerWalletId: string | null;
  payerShareAmount: number | null;
  receiptKey: string | null;
  settledAt: string | null;
  settlementProofKey: string | null;
  settlementWalletId: string | null;
  splitMode: SplitModeValue | null;
  targetWalletId: string | null;
  type: TransactionTypeValue;
  updatedAt: string;
  userId: string;
  walletId: string | null;
}

/** Catatan yang dikirim ke klien. Waktu berupa ISO 8601. */
export interface TransactionItem extends StoredTransaction {
  category: CategoryItem | null;
  counterpartyUser: UserRef | null;
  partnerWallet: WalletRef | null;
  receiptUrl: string | null;
  settlementProofUrl: string | null;
  settlementWallet: WalletRef | null;
  targetWallet: WalletRef | null;
  user: UserRef;
  wallet: WalletRef | null;
}

const RELATIONS = [
  "wallet",
  "targetWallet",
  "partnerWallet",
  "settlementWallet",
  "category",
  "user",
  "counterpartyUser",
] as const;

/** Relasi diambil sekaligus lewat JOIN, bukan satu query per relasi. */
export const TRANSACTION_JOINS = `
  LEFT JOIN "Wallet" w ON w."id" = t."walletId"
  LEFT JOIN "Wallet" tw ON tw."id" = t."targetWalletId"
  LEFT JOIN "Wallet" pw ON pw."id" = t."partnerWalletId"
  LEFT JOIN "Wallet" sw ON sw."id" = t."settlementWalletId"
  LEFT JOIN "Category" c ON c."id" = t."categoryId"
  LEFT JOIN "user" u ON u."id" = t."userId"
  LEFT JOIN "user" cu ON cu."id" = t."counterpartyUserId"`;

export const SELECT_TRANSACTIONS = `
  SELECT t.*,
    ${walletRefJson("w")} AS "wallet",
    ${walletRefJson("tw")} AS "targetWallet",
    ${walletRefJson("pw")} AS "partnerWallet",
    ${walletRefJson("sw")} AS "settlementWallet",
    ${categoryJson("c")} AS "category",
    ${userRefJson("u")} AS "user",
    ${userRefJson("cu")} AS "counterpartyUser"
  FROM "Transaction" t ${TRANSACTION_JOINS}`;

export const NEWEST_FIRST = `t."date" DESC, t."createdAt" DESC, t."id" DESC`;

const fileUrl = (key: string | null) => (key ? getFilePublicUrl(key) : null);

export function toTransactionItem(row: StoredTransaction): TransactionItem {
  const relations = Object.fromEntries(
    RELATIONS.map((name) => {
      const value = (row as unknown as Record<string, string | null>)[name];
      return [name, value ? JSON.parse(value) : null];
    })
  ) as Pick<TransactionItem, (typeof RELATIONS)[number]>;

  return {
    ...row,
    ...relations,
    isCoupleShared: Boolean(row.isCoupleShared),
    date: toIsoString(row.date),
    settledAt: row.settledAt && toIsoString(row.settledAt),
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
    receiptUrl: fileUrl(row.receiptKey),
    settlementProofUrl: fileUrl(row.settlementProofKey),
  };
}

export function transactionsQuery(
  db: D1Database,
  condition: string,
  ...params: unknown[]
): Query<TransactionItem[]> {
  return query(
    db.prepare(`${SELECT_TRANSACTIONS} WHERE ${condition}`).bind(...params),
    (rows: StoredTransaction[]) => rows.map(toTransactionItem)
  );
}

/** Catatan dengan id tertentu, dalam urutan id yang diminta. */
export function transactionsByIdQuery(
  db: D1Database,
  ids: readonly string[]
): Query<TransactionItem[]> {
  return query(
    db
      .prepare(
        `${SELECT_TRANSACTIONS} WHERE t."id" IN (SELECT value FROM json_each(?))`
      )
      .bind(JSON.stringify(ids)),
    (rows: StoredTransaction[]) =>
      rows
        .map(toTransactionItem)
        .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
  );
}

/**
 * Sebuah catatan beserta catatan yang terhubung: anak Patungan, atau catatan
 * cermin milik teman/pasangan.
 */
export function transactionFamilyQuery(
  db: D1Database,
  id: string
): Query<StoredTransaction[]> {
  return query(
    db
      .prepare(
        `SELECT t.* FROM "Transaction" t
         WHERE t."id" = ?1 OR t."linkedTransactionId" = ?1
           OR t."id" = (SELECT "linkedTransactionId" FROM "Transaction" WHERE "id" = ?1)
           OR t."linkedTransactionId" = (SELECT "linkedTransactionId" FROM "Transaction" WHERE "id" = ?1)`
      )
      .bind(id),
    (rows: StoredTransaction[]) => rows
  );
}

/** Lawan dari sebuah hutang atau piutang dua arah: piutang milik pihak lain, atau sebaliknya. */
export function findCounterpart(
  tx: StoredTransaction,
  family: readonly StoredTransaction[]
): StoredTransaction | null {
  if (tx.type !== "DEBT" && tx.type !== "RECEIVABLE") {
    return null;
  }
  const candidates = family.filter(
    (other) =>
      other.id !== tx.id &&
      other.type === (tx.type === "DEBT" ? "RECEIVABLE" : "DEBT") &&
      (!tx.counterpartyUserId || other.userId === tx.counterpartyUserId)
  );
  return (
    candidates.find((other) => other.id === tx.linkedTransactionId) ??
    candidates.at(0) ??
    null
  );
}
