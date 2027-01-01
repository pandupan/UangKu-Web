import { z } from "zod";
import { coupleSpaceQuery } from "./couple";
import {
  formatD1Timestamp,
  query,
  readAll,
  retryOnConflict,
  writeAll,
} from "./d1";
import type { DefaultCategorySeed } from "./defaults";
import { ApiError } from "./http";
import { ACTIVE_SPACE_ID, UNSETTLED } from "./sql";

export const resetAccountSchema = z.object({
  confirmation: z.literal("RESET", {
    error: 'Ketik "RESET" untuk mengonfirmasi reset data.',
  }),
});

export type ResetAccountInput = z.infer<typeof resetAccountSchema>;

const DEFAULT_WALLET = {
  name: "Tunai",
  type: "CASH" as const,
  balance: 0 as const,
  color: "#FFD54F",
  icon: "banknote",
} as const;

/** Sama persis dengan kategori awal di `defaults.ts` agar ikut satu batch atomik. */
const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  // Pengeluaran
  {
    name: "Makan & Minum",
    kind: "EXPENSE",
    icon: "utensils",
    color: "#E85D26",
  },
  {
    name: "Transportasi",
    kind: "EXPENSE",
    icon: "car",
    color: "#FFD54F",
  },
  {
    name: "Belanja",
    kind: "EXPENSE",
    icon: "shopping-bag",
    color: "#F472B6",
  },
  {
    name: "Tagihan",
    kind: "EXPENSE",
    icon: "receipt",
    color: "#60A5FA",
  },
  {
    name: "Hiburan",
    kind: "EXPENSE",
    icon: "gamepad-2",
    color: "#A78BFA",
  },
  {
    name: "Kesehatan",
    kind: "EXPENSE",
    icon: "heart-pulse",
    color: "#FB7185",
  },
  {
    name: "Lainnya",
    kind: "EXPENSE",
    icon: "circle-ellipsis",
    color: "#94A3B8",
  },
  // Pemasukan
  {
    name: "Gaji",
    kind: "INCOME",
    icon: "briefcase",
    color: "#8AE8A8",
  },
  {
    name: "Bonus",
    kind: "INCOME",
    icon: "sparkles",
    color: "#FFD54F",
  },
  {
    name: "Hadiah",
    kind: "INCOME",
    icon: "gift",
    color: "#F472B6",
  },
  {
    name: "Lainnya",
    kind: "INCOME",
    icon: "plus-circle",
    color: "#94A3B8",
  },
] as const;

export interface ResetAccountResult {
  categoriesCount: number;
  defaultWallet: {
    balance: 0;
    color: string;
    icon: string;
    id: string;
    name: string;
    type: "CASH";
  };
  deleted: {
    budgets: number;
    categories: number;
    recurring: number;
    transactions: number;
    wallets: number;
  };
  ok: true;
  unlinkedSpaceName: string | null;
}

/**
 * Menyusun perintah SQL untuk mereset seluruh data keuangan satu akun dalam
 * satu batch D1 atomik tanpa menghapus akun, sesi, kode teman, maupun pertemanan.
 */
function buildResetStatements(options: {
  db: D1Database;
  defaultWalletId: string;
  now: string;
  spaceId: string | null;
  userId: string;
  userName: string;
}) {
  const { db, defaultWalletId, now, spaceId, userId, userName } = options;
  const fallbackName = userName.trim() || "Teman";
  const coupleFallbackName = userName.trim() || "Pasangan";
  const userTxIds = `(SELECT "id" FROM "Transaction" WHERE "userId" = ?1)`;
  const userWalletIds = `(SELECT "id" FROM "Wallet" WHERE "userId" = ?1)`;

  const statements: D1PreparedStatement[] = [
    // Penjaga agar status Ruang Pasangan tidak berubah antara waktu baca dan tulis.
    db
      .prepare(
        `SELECT iif(COALESCE(${ACTIVE_SPACE_ID}, '') = ?2, 1, json('berubah'))`
      )
      .bind(userId, spaceId ?? ""),
  ];

  // Lepas Ruang Pasangan aktif dengan pola ADR 0006 agar saldo dan catatan pasangan tetap utuh.
  if (spaceId) {
    statements.push(
      db
        .prepare(
          `UPDATE "Wallet"
           SET "type" = iif("type" = 'SHARED', 'CASH', "type"),
               "isSharedWithPartner" = 0,
               "coupleSpaceId" = NULL,
               "updatedAt" = ?2
           WHERE "coupleSpaceId" = ?1
              OR ("isSharedWithPartner" = 1 AND "userId" IN (
                SELECT "userId" FROM "CoupleMember" WHERE "coupleSpaceId" = ?1
              ))`
        )
        .bind(spaceId, now),
      db
        .prepare(
          `UPDATE "Transaction" AS t
           SET "counterpartyUserId" = NULL,
               "linkedTransactionId" = NULL,
               "counterpartyName" = COALESCE(NULLIF("counterpartyName", ''), ?2),
               "debtStatus" = 'UNPAID',
               "settlementWalletId" = NULL,
               "settlementProofKey" = NULL,
               "updatedAt" = ?3
           WHERE t."coupleSpaceId" = ?1
             AND t."counterpartyUserId" IS NOT NULL
             AND ${UNSETTLED}`
        )
        .bind(spaceId, coupleFallbackName, now),
      db
        .prepare(
          `UPDATE "Transaction"
           SET "coupleSpaceId" = NULL,
               "isCoupleShared" = 0,
               "updatedAt" = ?2
           WHERE "coupleSpaceId" = ?1`
        )
        .bind(spaceId, now),
      db
        .prepare(`DELETE FROM "CoupleMember" WHERE "coupleSpaceId" = ?1`)
        .bind(spaceId),
      db.prepare(`DELETE FROM "CoupleSpace" WHERE "id" = ?1`).bind(spaceId)
    );
  }

  // Putus tautan catatan milik teman atau pasangan sebelum baris milik pengguna ini dihapus.
  statements.push(
    db
      .prepare(
        `UPDATE "Transaction" AS t
         SET "counterpartyUserId" = NULL,
             "linkedTransactionId" = NULL,
             "counterpartyName" = COALESCE(NULLIF("counterpartyName", ''), ?2),
             "debtStatus" = 'UNPAID',
             "settlementWalletId" = NULL,
             "settlementProofKey" = NULL,
             "updatedAt" = ?3
         WHERE t."userId" <> ?1
           AND (t."counterpartyUserId" = ?1 OR t."linkedTransactionId" IN ${userTxIds})
           AND ${UNSETTLED}`
      )
      .bind(userId, fallbackName, now),
    db
      .prepare(
        `UPDATE "Transaction"
         SET "counterpartyUserId" = NULL,
             "linkedTransactionId" = NULL,
             "counterpartyName" = COALESCE(NULLIF("counterpartyName", ''), ?2),
             "updatedAt" = ?3
         WHERE "userId" <> ?1
           AND ("counterpartyUserId" = ?1 OR "linkedTransactionId" IN ${userTxIds})`
      )
      .bind(userId, fallbackName, now),
    db
      .prepare(
        `UPDATE "Transaction"
         SET "walletId" = iif("walletId" IN ${userWalletIds}, NULL, "walletId"),
             "targetWalletId" = iif("targetWalletId" IN ${userWalletIds}, NULL, "targetWalletId"),
             "partnerWalletId" = iif("partnerWalletId" IN ${userWalletIds}, NULL, "partnerWalletId"),
             "settlementWalletId" = iif("settlementWalletId" IN ${userWalletIds}, NULL, "settlementWalletId"),
             "updatedAt" = ?2
         WHERE "userId" <> ?1
           AND ("walletId" IN ${userWalletIds}
                OR "targetWalletId" IN ${userWalletIds}
                OR "partnerWalletId" IN ${userWalletIds}
                OR "settlementWalletId" IN ${userWalletIds})`
      )
      .bind(userId, now)
  );

  // Urutan hapus aman terhadap foreign key: anak dulu, baru Category dan Wallet.
  const deleteStartIndex = statements.length;
  statements.push(
    db.prepare(`DELETE FROM "Transaction" WHERE "userId" = ?1`).bind(userId),
    db.prepare(`DELETE FROM "Budget" WHERE "userId" = ?1`).bind(userId),
    db
      .prepare(`DELETE FROM "RecurringTransaction" WHERE "userId" = ?1`)
      .bind(userId),
    db.prepare(`DELETE FROM "Category" WHERE "userId" = ?1`).bind(userId),
    db.prepare(`DELETE FROM "Wallet" WHERE "userId" = ?1`).bind(userId),
    // Isi ulang dompet Tunai Rp 0 dan 11 kategori awal dalam batch yang sama.
    db
      .prepare(
        `INSERT INTO "Wallet" ("id", "userId", "name", "type", "balance", "color", "icon", "createdAt", "updatedAt")
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?7)`
      )
      .bind(
        defaultWalletId,
        userId,
        DEFAULT_WALLET.name,
        DEFAULT_WALLET.type,
        DEFAULT_WALLET.color,
        DEFAULT_WALLET.icon,
        now
      ),
    db
      .prepare(
        `INSERT INTO "Category" ("id", "userId", "name", "kind", "icon", "color", "isDefault", "createdAt", "updatedAt")
         SELECT value->>'id', ?1, value->>'name', value->>'kind', value->>'icon', value->>'color', 1, ?2, ?2
         FROM json_each(?3)`
      )
      .bind(
        userId,
        now,
        JSON.stringify(
          DEFAULT_CATEGORIES.map((category) => ({
            ...category,
            id: crypto.randomUUID(),
          }))
        )
      )
  );

  return { statements, deleteStartIndex };
}

/**
 * Mereset semua data keuangan pengguna kembali ke nol (dompet Tunai Rp 0 dan 11
 * kategori awal) tanpa menghapus akun, sesi login, kode teman, atau pertemanan.
 */
export function resetUserAccount(
  db: D1Database,
  userId: string
): Promise<ResetAccountResult> {
  return retryOnConflict(async () => {
    const { profile, space } = await readAll(db, {
      profile: query(
        db.prepare(`SELECT "name" FROM "user" WHERE "id" = ?`).bind(userId),
        (rows: { name: string }[]) => rows.at(0)
      ),
      space: coupleSpaceQuery(db, userId),
    });
    if (!profile) {
      throw new ApiError(404, "Profil pengguna tidak ditemukan.");
    }

    const defaultWalletId = crypto.randomUUID();
    const { statements, deleteStartIndex } = buildResetStatements({
      db,
      defaultWalletId,
      now: formatD1Timestamp(),
      spaceId: space?.id ?? null,
      userId,
      userName: profile.name,
    });
    const results = await writeAll(db, statements);

    return {
      ok: true,
      unlinkedSpaceName: space?.name ?? null,
      defaultWallet: {
        id: defaultWalletId,
        name: DEFAULT_WALLET.name,
        type: DEFAULT_WALLET.type,
        balance: DEFAULT_WALLET.balance,
        color: DEFAULT_WALLET.color,
        icon: DEFAULT_WALLET.icon,
      },
      categoriesCount: DEFAULT_CATEGORIES.length,
      deleted: {
        transactions: results[deleteStartIndex].meta.changes,
        budgets: results[deleteStartIndex + 1].meta.changes,
        recurring: results[deleteStartIndex + 2].meta.changes,
        categories: results[deleteStartIndex + 3].meta.changes,
        wallets: results[deleteStartIndex + 4].meta.changes,
      },
    };
  });
}
