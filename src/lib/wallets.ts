import type { CreateWalletInput, UpdateWalletInput } from "./api-types";
import type { UserRef, WalletRef } from "./columns";
import { userRefJson } from "./columns";
import type { Query } from "./d1";
import {
  formatD1Timestamp,
  insertRows,
  jsonObject,
  query,
  readAll,
  updateRow,
  writeAll,
} from "./d1";
import { ApiError } from "./http";
import type { AppPrismaClient } from "./prisma";
import { ACTIVE_SPACE_ID, PARTNER_ID } from "./sql";
import { isOwnedWalletIcon } from "./storage-keys";

const DEFAULT_LOOK = {
  SHARED: { color: "#A78BFA", icon: "shared" },
  INVESTMENT: { color: "#60A5FA", icon: "investment" },
  CASH: { color: "#FFD54F", icon: "wallet" },
  BANK: { color: "#FFD54F", icon: "bank" },
  EWALLET: { color: "#FFD54F", icon: "ewallet" },
} as const;

export interface WalletItem extends WalletRef {
  balance: number;
  coupleSpace: { id: string; name: string; status: string } | null;
  isOwner: boolean;
  user: UserRef;
}

export interface PartnerWallet {
  icon: string;
  id: string;
  isSharedWithPartner: boolean;
  name: string;
  type: WalletRef["type"];
}

/** Dompet Bersama di Ruang Pasangan pengguna, dan dompet pribadi yang dibagikan pasangannya. */
const VISIBLE = `(w."userId" = ?1
  OR (w."type" = 'SHARED' AND w."coupleSpaceId" = ${ACTIVE_SPACE_ID})
  OR (w."isSharedWithPartner" = 1 AND w."userId" = ${PARTNER_ID}))`;

function walletsQuery(
  db: D1Database,
  condition: string,
  ...params: string[]
): Query<WalletItem[]> {
  return query(
    db
      .prepare(
        `SELECT w."id", w."userId", w."coupleSpaceId", w."name", w."type", w."balance",
           w."color", w."icon", w."isSharedWithPartner", w."isArchived",
           w."userId" = ?1 AS "isOwner", ${userRefJson("u")} AS "user",
           ${jsonObject("s", ["id", "name", "status"])} AS "coupleSpace"
         FROM "Wallet" w JOIN "user" u ON u."id" = w."userId"
         LEFT JOIN "CoupleSpace" s ON s."id" = w."coupleSpaceId"
         WHERE ${condition}`
      )
      .bind(...params),
    (rows: Record<keyof WalletItem, never>[]) =>
      rows.map((row) => ({
        ...row,
        isOwner: Boolean(row.isOwner),
        isSharedWithPartner: Boolean(row.isSharedWithPartner),
        isArchived: Boolean(row.isArchived),
        user: JSON.parse(row.user),
        coupleSpace: JSON.parse(row.coupleSpace),
      }))
  );
}

/** Dompet aktif yang boleh dilihat, milik sendiri lebih dulu. */
export const visibleWalletsQuery = (db: D1Database, userId: string) =>
  walletsQuery(
    db,
    `w."isArchived" = 0 AND ${VISIBLE} ORDER BY "isOwner" DESC, w."type", w."createdAt"`,
    userId
  );

/** Dompet terarsip milik sendiri dan Dompet Bersama, yang terakhir diarsipkan lebih dulu. */
export const archivedWalletsQuery = (db: D1Database, userId: string) =>
  walletsQuery(
    db,
    `w."isArchived" = 1 AND (w."userId" = ?1 OR w."type" = 'SHARED') AND ${VISIBLE}
     ORDER BY w."updatedAt" DESC`,
    userId
  );

const walletQuery = (db: D1Database, userId: string, id: string) =>
  walletsQuery(db, `w."id" = ?2 AND ${VISIBLE}`, userId, id);

/** Milik sendiri dan Dompet Bersama, tanpa dompet pribadi yang dibagikan pasangan. */
export const isOwnOrShared = (wallet: WalletItem) =>
  wallet.isOwner || wallet.type === "SHARED";

/** Dompet pribadi didahulukan. Dompet Bersama hanya dipakai bila tidak ada pilihan lain. */
function preferPersonal(wallets: PartnerWallet[]): PartnerWallet[] {
  const personal = wallets.filter(({ type }) => type !== "SHARED");
  return personal.length > 0 ? personal : wallets;
}

/**
 * Dompet pasangan yang bisa dipilih saat bayar masing-masing, tanpa saldonya.
 * Urutan pertama adalah pilihan bawaan.
 */
export function partnerWalletsQuery(
  db: D1Database,
  userId: string
): Query<PartnerWallet[]> {
  return query(
    db
      .prepare(
        `SELECT "id", "name", "icon", "type", "isSharedWithPartner" FROM "Wallet"
         WHERE "isArchived" = 0 AND "userId" = ${PARTNER_ID}
         ORDER BY "isSharedWithPartner" DESC, "createdAt"`
      )
      .bind(userId),
    (rows: PartnerWallet[]) =>
      preferPersonal(
        rows.map((row) => ({
          ...row,
          isSharedWithPartner: Boolean(row.isSharedWithPartner),
        }))
      )
  );
}

/** Sama dengan `partnerWalletsQuery`, untuk route yang memakai Prisma. */
export async function getPartnerWalletsForCouple(
  prisma: AppPrismaClient,
  partnerUserId: string
): Promise<PartnerWallet[]> {
  return preferPersonal(
    await prisma.wallet.findMany({
      where: { userId: partnerUserId, isArchived: false },
      orderBy: [{ isSharedWithPartner: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        icon: true,
        type: true,
        isSharedWithPartner: true,
      },
    })
  );
}

const activeSpaceQuery = (db: D1Database, userId: string) =>
  query(
    db.prepare(`SELECT ${ACTIVE_SPACE_ID} AS "id"`).bind(userId),
    ([row]: { id: string | null }[]) => row.id
  );

function requireSpace(spaceId: string | null): string {
  if (!spaceId) {
    throw new ApiError(
      400,
      "Dompet Bersama hanya bisa dipakai di Ruang Pasangan yang aktif."
    );
  }
  return spaceId;
}

export async function createWallet(
  db: D1Database,
  userId: string,
  input: CreateWalletInput
): Promise<WalletItem> {
  const { balance, name, type } = input;
  const look = DEFAULT_LOOK[type];
  const icon = input.icon ?? look.icon;
  if (!isOwnedWalletIcon(icon, userId)) {
    throw new ApiError(403, "Ikon dompet bukan milik akun kamu.");
  }
  const isShared = type === "SHARED";
  const { spaceId } = await readAll(db, {
    spaceId: activeSpaceQuery(db, userId),
  });
  if (isShared && input.coupleSpaceId && input.coupleSpaceId !== spaceId) {
    throw new ApiError(
      403,
      "Dompet Bersama hanya dapat dibuat pada Ruang Pasangan aktif milikmu."
    );
  }

  const id = crypto.randomUUID();
  const now = formatD1Timestamp();
  const saved = walletQuery(db, userId, id);
  const [, result] = await writeAll(db, [
    insertRows(db, "Wallet", [
      {
        id,
        userId,
        coupleSpaceId: isShared ? requireSpace(spaceId) : null,
        name,
        type,
        balance,
        color: input.color ?? look.color,
        icon,
        isSharedWithPartner: isShared || input.isSharedWithPartner === true,
        createdAt: now,
        updatedAt: now,
      },
    ]),
    saved.statement,
  ]);
  return saved.read(result.results as never[])[0];
}

function requireEditable(wallet: WalletItem | undefined): WalletItem {
  if (!wallet) {
    throw new ApiError(404, "Dompet tidak ditemukan.");
  }
  if (!isOwnOrShared(wallet)) {
    throw new ApiError(
      403,
      "Kamu tidak memiliki izin untuk mengubah Dompet ini."
    );
  }
  return wallet;
}

export async function updateWallet(
  db: D1Database,
  userId: string,
  id: string,
  changes: UpdateWalletInput
): Promise<WalletItem> {
  const saved = walletQuery(db, userId, id);
  const { spaceId, wallets } = await readAll(db, {
    spaceId: activeSpaceQuery(db, userId),
    wallets: saved,
  });
  const current = requireEditable(wallets[0]);
  if (
    changes.icon &&
    changes.icon !== current.icon &&
    !isOwnedWalletIcon(changes.icon, userId)
  ) {
    throw new ApiError(
      403,
      "Foto ikon Dompet tidak valid atau bukan milikmu.",
      "INVALID_WALLET_ICON"
    );
  }

  const isShared = (changes.type ?? current.type) === "SHARED";
  // Dompet yang berhenti menjadi Dompet Bersama tidak lagi terlihat pasangan.
  const keepsSharing = current.type !== "SHARED" && current.isSharedWithPartner;
  const [, result] = await writeAll(db, [
    updateRow(
      db,
      "Wallet",
      { id },
      {
        ...changes,
        coupleSpaceId: isShared
          ? (current.coupleSpaceId ?? requireSpace(spaceId))
          : null,
        isSharedWithPartner:
          isShared || (changes.isSharedWithPartner ?? keepsSharing),
        updatedAt: formatD1Timestamp(),
      }
    ),
    saved.statement,
  ]);
  return saved.read(result.results as never[])[0];
}

/** Menghapus dompet kosong. Dompet yang punya catatan hanya diarsipkan supaya riwayatnya utuh. */
export async function removeWallet(
  db: D1Database,
  userId: string,
  id: string
): Promise<WalletItem | null> {
  const saved = walletQuery(db, userId, id);
  const { wallets } = await readAll(db, { wallets: saved });
  requireEditable(wallets[0]);
  const results = await writeAll(db, [
    db
      .prepare(
        `DELETE FROM "Wallet" WHERE "id" = ?1 AND NOT EXISTS (
           SELECT 1 FROM "Transaction" WHERE "walletId" = ?1 OR "targetWalletId" = ?1
             OR "partnerWalletId" = ?1 OR "settlementWalletId" = ?1)`
      )
      .bind(id),
    updateRow(
      db,
      "Wallet",
      { id },
      { isArchived: true, updatedAt: formatD1Timestamp() }
    ),
    saved.statement,
  ]);
  return saved.read(results[2].results as never[])[0] ?? null;
}
