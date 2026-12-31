import { generateInviteCode } from "./accounting";
import { formatD1Timestamp } from "./d1";

/** Dompet dan kategori awal untuk akun baru (PRD 3.1). */

export const DEFAULT_WALLET = {
  name: "Tunai",
  type: "CASH" as const,
  color: "#FFD54F",
  icon: "banknote",
} as const;

export interface DefaultCategorySeed {
  readonly color: string;
  readonly icon: string;
  readonly kind: "EXPENSE" | "INCOME";
  readonly name: string;
}

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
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

/**
 * Mengisi akun baru dengan Kode Teman, dompet Tunai, dan kategori awal.
 * Aman diulang: yang sudah ada tidak ditimpa.
 */
export async function seedNewUser(
  db: D1Database,
  userId: string
): Promise<void> {
  const now = formatD1Timestamp();
  await db.batch([
    db
      .prepare(
        `UPDATE OR IGNORE "user" SET "friendCode" = ?, "updatedAt" = ?
         WHERE "id" = ? AND "friendCode" IS NULL`
      )
      .bind(generateInviteCode(), now, userId),
    db
      .prepare(
        `INSERT INTO "Wallet" ("id", "userId", "name", "type", "balance", "color", "icon", "createdAt", "updatedAt")
         SELECT ?1, ?2, ?3, ?4, 0, ?5, ?6, ?7, ?7
         WHERE NOT EXISTS (SELECT 1 FROM "Wallet" WHERE "userId" = ?2)`
      )
      .bind(
        crypto.randomUUID(),
        userId,
        DEFAULT_WALLET.name,
        DEFAULT_WALLET.type,
        DEFAULT_WALLET.color,
        DEFAULT_WALLET.icon,
        now
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO "Category" ("id", "userId", "name", "kind", "icon", "color", "isDefault", "createdAt", "updatedAt")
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
      ),
  ]);
}
