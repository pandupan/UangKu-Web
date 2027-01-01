import type { WalletTypeValue } from "../accounting";
import type { Query } from "../d1";
import { query } from "../d1";
import { ApiError } from "../http";
import { ACTIVE_SPACE_ID, PARTNER_ID } from "../sql";

export interface UsableWallet {
  id: string;
  ownerId: string;
  type: WalletTypeValue;
}

interface Person {
  id: string;
  name: string;
}

/** Semua yang boleh dipakai pengguna saat mencatat: dompet, kategori, teman, dan pasangannya. */
export interface WriteContext {
  categoryIds: ReadonlySet<string>;
  friends: readonly Person[];
  partner: Person | null;
  /** Urutan pertama adalah dompet bawaan saat pasangan ikut membayar. */
  partnerWallets: readonly UsableWallet[];
  spaceId: string | null;
  user: Person;
  wallets: readonly UsableWallet[];
}

/** Dompet milik pengguna `?1` dan Dompet Bersama di Ruang Pasangannya. */
const USABLE_WALLET = `"isArchived" = 0 AND ("userId" = ?1
  OR ("type" = 'SHARED' AND "coupleSpaceId" = ${ACTIVE_SPACE_ID}))`;

const list = <T>(statement: D1PreparedStatement): Query<T[]> =>
  query(statement, (rows: T[]) => rows);

export function usableWalletsQuery(
  db: D1Database,
  userId: string
): Query<UsableWallet[]> {
  return list(
    db
      .prepare(
        `SELECT "id", "userId" AS "ownerId", "type" FROM "Wallet" WHERE ${USABLE_WALLET}`
      )
      .bind(userId)
  );
}

export function writeContextQueries(db: D1Database, userId: string) {
  const forUser = <T>(sql: string) => list<T>(db.prepare(sql).bind(userId));
  return {
    space: forUser<{
      partnerId: string | null;
      partnerName: string;
      spaceId: string;
    }>(
      `SELECT ${ACTIVE_SPACE_ID} AS "spaceId", p."id" AS "partnerId", p."name" AS "partnerName"
       FROM (SELECT 1) LEFT JOIN "user" p ON p."id" = ${PARTNER_ID}`
    ),
    wallets: usableWalletsQuery(db, userId),
    partnerWallets: forUser<UsableWallet>(
      `SELECT "id", "userId" AS "ownerId", "type" FROM "Wallet"
       WHERE "isArchived" = 0 AND "userId" = ${PARTNER_ID}
       ORDER BY "type" = 'SHARED', "isSharedWithPartner" DESC, "createdAt"`
    ),
    categories: forUser<{ id: string }>(
      `SELECT "id" FROM "Category" WHERE "userId" = ?1`
    ),
    friends: forUser<Person>(
      `SELECT u."id", u."name" FROM "Friendship" f
       JOIN "user" u ON u."id" = iif(f."userId" = ?1, f."friendUserId", f."userId")
       WHERE f."status" = 'ACCEPTED' AND (f."userId" = ?1 OR f."friendUserId" = ?1)`
    ),
  };
}

type ContextRows = {
  [K in keyof ReturnType<typeof writeContextQueries>]: ReturnType<
    ReturnType<typeof writeContextQueries>[K]["read"]
  >;
};

export function toWriteContext(user: Person, rows: ContextRows): WriteContext {
  const [space] = rows.space;
  return {
    user: { id: user.id, name: user.name },
    spaceId: space.spaceId,
    partner: space.partnerId
      ? { id: space.partnerId, name: space.partnerName }
      : null,
    wallets: rows.wallets,
    partnerWallets: rows.partnerWallets,
    categoryIds: new Set(rows.categories.map(({ id }) => id)),
    friends: rows.friends,
  };
}

export function requireWallet(
  wallets: readonly UsableWallet[],
  walletId: string
): UsableWallet {
  const wallet = wallets.find(({ id }) => id === walletId);
  if (!wallet) {
    throw new ApiError(404, "Dompet tidak ditemukan atau sudah diarsipkan.");
  }
  return wallet;
}

export function requireCategory(
  context: Pick<WriteContext, "categoryIds">,
  categoryId: string | null | undefined
): string | null {
  if (categoryId && !context.categoryIds.has(categoryId)) {
    throw new ApiError(400, "Kategori tidak ditemukan.");
  }
  return categoryId ?? null;
}

/** Dompet pasangan yang ikut dipotong. Tanpa pilihan berarti dompet pertamanya. */
export function requirePartnerWallet(
  context: WriteContext,
  walletId: string | null | undefined
): string {
  const { partnerWallets, wallets } = context;
  if (!walletId) {
    const [first] = partnerWallets;
    if (!first) {
      throw new ApiError(
        400,
        "Pasangan belum memiliki Dompet aktif yang dapat dipotong."
      );
    }
    return first.id;
  }
  const isPartnerWallet = partnerWallets.some(({ id }) => id === walletId);
  const isSharedWallet = wallets.some(
    ({ id, type }) => id === walletId && type === "SHARED"
  );
  if (!(isPartnerWallet || isSharedWallet)) {
    throw new ApiError(
      403,
      "Dompet yang dipilih bukan milik pasangan di Ruang Pasangan aktif."
    );
  }
  return walletId;
}
