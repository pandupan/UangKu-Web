import type {
  CoupleDashboardSummary,
  DebtStatusValue,
  SplitModeValue,
  TransactionTypeValue,
} from "./accounting";
import {
  calculateCoupleDashboardSummary,
  formatIDR,
  generateInviteCode,
} from "./accounting";
import type { Query } from "./d1";
import {
  ConflictError,
  formatD1Timestamp,
  insertRows,
  jsonObject,
  query,
  readAll,
  toIsoString,
  writeAll,
} from "./d1";
import { ApiError } from "./http";
import type { Period } from "./period";
import { ACTIVE_SPACE_ID, SHARED_SCOPE, UNSETTLED } from "./sql";
import type { TransactionItem } from "./transactions/rows";
import { NEWEST_FIRST, transactionsQuery } from "./transactions/rows";
import type { WalletItem } from "./wallets";
import { partnerWalletsQuery, visibleWalletsQuery } from "./wallets";

/** Daftar catatan bersama dibatasi. Ringkasannya tetap menghitung semuanya. */
const MAX_SHARED_TRANSACTIONS = 500;

export interface CoupleMember {
  coupleSpaceId: string;
  id: string;
  joinedAt: string;
  role: "OWNER" | "PARTNER";
  user: { email: string; id: string; image: string | null; name: string };
  userId: string;
}

export interface CoupleSpace {
  archivedAt: string | null;
  createdAt: string;
  id: string;
  inviteCode: string;
  members: CoupleMember[];
  name: string;
  status: "ACTIVE" | "ARCHIVED";
  updatedAt: string;
}

/** Pemasukan dan pengeluaran bersama yang sudah dijumlahkan per orang dan per cara bayar. */
interface SharedFlow {
  amount: number;
  counterpartyUserId: string | null;
  partnerShareAmount: number | null;
  payerShareAmount: number | null;
  splitMode: SplitModeValue | null;
  type: TransactionTypeValue;
  userId: string;
}

interface Obligation {
  amount: number;
  counterpartyUserId: string | null;
  debtStatus: DebtStatusValue | null;
  type: TransactionTypeValue;
  userId: string;
}

export interface CoupleOverview {
  netDebtText: string;
  partner: CoupleMember["user"] | null;
  space: CoupleSpace;
  summary: CoupleDashboardSummary;
  wallets: WalletItem[];
}

export function coupleSpaceQuery(
  db: D1Database,
  userId: string
): Query<CoupleSpace | null> {
  const member = jsonObject("m", [
    "id",
    "coupleSpaceId",
    "userId",
    "role",
    "joinedAt",
  ]);
  const user = jsonObject("u", ["id", "name", "email", "image"]);
  return query(
    db
      .prepare(
        `SELECT s."id", s."name", s."inviteCode", s."status", s."archivedAt",
           s."createdAt", s."updatedAt", ${member} AS "member", ${user} AS "user"
         FROM "CoupleSpace" s JOIN "CoupleMember" m ON m."coupleSpaceId" = s."id"
         JOIN "user" u ON u."id" = m."userId"
         WHERE s."id" = ${ACTIVE_SPACE_ID} ORDER BY m."joinedAt"`
      )
      .bind(userId),
    (rows: (CoupleSpace & { member: string; user: string })[]) => {
      if (rows.length === 0) {
        return null;
      }
      const [{ member: _member, user: _user, ...space }] = rows;
      return {
        ...space,
        createdAt: toIsoString(space.createdAt),
        updatedAt: toIsoString(space.updatedAt),
        members: rows.map((row) => {
          const parsed = JSON.parse(row.member);
          return {
            ...parsed,
            joinedAt: toIsoString(parsed.joinedAt),
            user: JSON.parse(row.user),
          };
        }),
      };
    }
  );
}

const periodFilter = (period: Period | null) =>
  period ? `t."date" >= ?2 AND t."date" < ?3` : "1";

const periodValues = (period: Period | null) =>
  period
    ? [formatD1Timestamp(period.start), formatD1Timestamp(period.end)]
    : [];

/** Bacaan untuk menghitung ringkasan Ruang Pasangan pada satu periode. */
export function coupleQueries(
  db: D1Database,
  userId: string,
  period: Period | null
) {
  return {
    space: coupleSpaceQuery(db, userId),
    wallets: visibleWalletsQuery(db, userId),
    obligations: query(
      db
        .prepare(
          `SELECT t."type", t."userId", t."counterpartyUserId", t."debtStatus", t."amount"
           FROM "Transaction" t WHERE t."coupleSpaceId" = ${ACTIVE_SPACE_ID} AND ${UNSETTLED}`
        )
        .bind(userId),
      (rows: Obligation[]) => rows
    ),
    sharedFlow: query(
      db
        .prepare(
          `SELECT t."type", t."userId", t."counterpartyUserId", t."splitMode",
             SUM(t."amount") AS "amount",
             SUM(t."payerShareAmount") AS "payerShareAmount",
             SUM(t."partnerShareAmount") AS "partnerShareAmount"
           FROM "Transaction" t
           WHERE ${SHARED_SCOPE} AND t."type" IN ('INCOME', 'EXPENSE') AND ${periodFilter(period)}
           GROUP BY t."type", t."userId", t."counterpartyUserId", t."splitMode", t."payerShareAmount" IS NULL`
        )
        .bind(userId, ...periodValues(period)),
      (rows: SharedFlow[]) => rows
    ),
  };
}

type CoupleRows = {
  [K in keyof ReturnType<typeof coupleQueries>]: ReturnType<
    ReturnType<typeof coupleQueries>[K]["read"]
  >;
};

function describeNetDebt(
  {
    creditorUserId,
    debtorUserId,
    netAmount,
  }: CoupleDashboardSummary["netDebt"],
  members: readonly CoupleMember[]
): string {
  if (netAmount <= 0) {
    return "Sudah impas!";
  }
  const nameOf = (id: string | null) =>
    members.find(({ userId }) => userId === id)?.user.name ?? "Pasangan";
  return `${nameOf(debtorUserId)} berhutang ${formatIDR(netAmount)} ke ${nameOf(creditorUserId)}`;
}

/** Ringkasan Ruang Pasangan, atau null bila tidak punya Ruang Pasangan aktif. */
export function toCoupleOverview(
  userId: string,
  rows: CoupleRows
): CoupleOverview | null {
  const { space } = rows;
  if (!space) {
    return null;
  }
  const wallets = rows.wallets.filter(
    (wallet) => wallet.coupleSpaceId === space.id || wallet.isSharedWithPartner
  );
  const summary = calculateCoupleDashboardSummary({
    coupleSpaceId: space.id,
    memberIds: space.members.map((member) => member.userId),
    wallets,
    transactions: [...rows.sharedFlow, ...rows.obligations].map((tx) => ({
      ...tx,
      coupleSpaceId: space.id,
    })),
  });
  return {
    space,
    partner:
      space.members.find((member) => member.userId !== userId)?.user ?? null,
    summary,
    netDebtText: describeNetDebt(summary.netDebt, space.members),
    wallets,
  };
}

/** Isi halaman Ruang Pasangan. */
export async function getCouplePage(
  db: D1Database,
  userId: string,
  period: Period | null
) {
  const rows = await readAll(db, {
    ...coupleQueries(db, userId, period),
    partnerWallets: partnerWalletsQuery(db, userId),
    transactions: transactionsQuery(
      db,
      `${SHARED_SCOPE} AND ${periodFilter(period)}
         AND (t."userId" = ?1 OR t."type" IN ('INCOME', 'EXPENSE', 'TRANSFER'))
       ORDER BY ${NEWEST_FIRST} LIMIT ${MAX_SHARED_TRANSACTIONS}`,
      userId,
      ...periodValues(period)
    ),
    unsettled: transactionsQuery(
      db,
      `t."userId" = ?1 AND t."coupleSpaceId" = ${ACTIVE_SPACE_ID} AND ${UNSETTLED}
       ORDER BY ${NEWEST_FIRST}`,
      userId
    ),
  });
  const overview = toCoupleOverview(userId, rows);
  if (!overview) {
    return null;
  }

  const { space, summary, netDebtText, wallets } = overview;
  return {
    ...space,
    inviteUrl: inviteUrl(space.inviteCode),
    summary,
    netDebtText,
    // Dompet Bersama tampil lebih dulu.
    wallets: wallets.toSorted((a, b) => b.type.localeCompare(a.type)),
    partnerWallets: rows.partnerWallets,
    transactions: rows.transactions,
    pendingConfirmations: rows.unsettled
      .filter((tx) => tx.debtStatus === "PENDING_CONFIRMATION")
      .map((tx) => ({ ...tx, direction: confirmationDirection(tx) })),
    unsettledObligations: rows.unsettled,
  };
}

const confirmationDirection = (tx: TransactionItem) =>
  tx.type === "RECEIVABLE" ? "INCOMING_CONFIRM" : "AWAITING_PARTNER";

const inviteUrl = (inviteCode: string) => `/couple?join=${inviteCode}`;

/** Membuat Ruang Pasangan beserta Dompet Bersama pertamanya. */
export async function createCoupleSpace(
  db: D1Database,
  userId: string,
  name: string
) {
  const now = formatD1Timestamp();
  const spaceId = crypto.randomUUID();
  const walletId = crypto.randomUUID();
  const space = coupleSpaceQuery(db, userId);
  const wallets = visibleWalletsQuery(db, userId);
  try {
    const results = await writeAll(db, [
      db
        .prepare(`SELECT iif(${ACTIVE_SPACE_ID} IS NULL, 1, json('sudah ada'))`)
        .bind(userId),
      insertRows(db, "CoupleSpace", [
        {
          id: spaceId,
          name,
          inviteCode: generateInviteCode(),
          createdAt: now,
          updatedAt: now,
        },
      ]),
      insertRows(db, "CoupleMember", [
        {
          id: crypto.randomUUID(),
          coupleSpaceId: spaceId,
          userId,
          role: "OWNER",
          joinedAt: now,
        },
      ]),
      insertRows(db, "Wallet", [
        {
          id: walletId,
          userId,
          coupleSpaceId: spaceId,
          name: "Dompet Bersama",
          type: "SHARED",
          color: "#A78BFA",
          icon: "users",
          isSharedWithPartner: true,
          createdAt: now,
          updatedAt: now,
        },
      ]),
      space.statement,
      wallets.statement,
    ]);
    const created = space.read(results[4].results as never[]);
    return {
      space: created && {
        ...created,
        inviteUrl: inviteUrl(created.inviteCode),
      },
      defaultWallet: wallets
        .read(results[5].results as never[])
        .find(({ id }) => id === walletId),
    };
  } catch (error) {
    if (error instanceof ConflictError) {
      throw new ApiError(
        409,
        "Kamu sudah memiliki Ruang Pasangan aktif. Keluar terlebih dahulu jika ingin membuat yang baru.",
        undefined,
        { cause: error }
      );
    }
    throw error;
  }
}

export async function joinCoupleSpace(
  db: D1Database,
  userId: string,
  inviteCode: string
): Promise<CoupleSpace> {
  const { mine, target } = await readAll(db, {
    mine: coupleSpaceQuery(db, userId),
    target: query(
      db
        .prepare(
          `SELECT "id" FROM "CoupleSpace" WHERE "inviteCode" = ? AND "status" = 'ACTIVE'`
        )
        .bind(inviteCode),
      (rows: { id: string }[]) => rows.at(0)
    ),
  });
  if (mine) {
    throw new ApiError(
      409,
      mine.id === target?.id
        ? "Kamu sudah menjadi anggota Ruang Pasangan ini."
        : "Kamu sudah bergabung di Ruang Pasangan aktif lainnya."
    );
  }
  if (!target) {
    throw new ApiError(404, "Kode undangan tidak ditemukan.");
  }

  // Syaratnya diperiksa lagi saat menulis supaya dua orang tidak masuk bersamaan.
  const space = coupleSpaceQuery(db, userId);
  const [joined, result] = await writeAll(db, [
    db
      .prepare(
        `INSERT INTO "CoupleMember" ("id", "coupleSpaceId", "userId", "role", "joinedAt")
         SELECT ?2, ?3, ?1, 'PARTNER', ?4
         WHERE (SELECT COUNT(*) FROM "CoupleMember" WHERE "coupleSpaceId" = ?3) < 2
           AND ${ACTIVE_SPACE_ID} IS NULL`
      )
      .bind(userId, crypto.randomUUID(), target.id, formatD1Timestamp()),
    space.statement,
  ]);
  const saved = space.read(result.results as never[]);
  if (joined.meta.changes === 0 || !saved) {
    throw new ApiError(
      409,
      "Ruang Pasangan ini sudah penuh (maksimal 2 anggota)."
    );
  }
  return saved;
}

/**
 * Membubarkan Ruang Pasangan (ADR 0006). Saldo tetap di pemilik dompet, dan
 * hutang yang belum lunas menjadi catatan satu arah di masing-masing akun.
 */
export async function leaveCoupleSpace(
  db: D1Database,
  userId: string
): Promise<string> {
  const { space } = await readAll(db, { space: coupleSpaceQuery(db, userId) });
  if (!space) {
    throw new ApiError(404, "Kamu tidak memiliki Ruang Pasangan aktif.");
  }
  const run = (sql: string, ...values: string[]) =>
    db.prepare(sql).bind(space.id, ...values);
  const now = formatD1Timestamp();
  await writeAll(db, [
    run(
      `UPDATE "Wallet" SET "type" = iif("type" = 'SHARED', 'CASH', "type"),
         "isSharedWithPartner" = 0, "coupleSpaceId" = NULL, "updatedAt" = ?2
       WHERE "coupleSpaceId" = ?1 OR ("isSharedWithPartner" = 1 AND "userId" IN (
         SELECT "userId" FROM "CoupleMember" WHERE "coupleSpaceId" = ?1))`,
      now
    ),
    run(
      `UPDATE "Transaction" AS t SET "counterpartyUserId" = NULL, "linkedTransactionId" = NULL,
         "counterpartyName" = COALESCE(NULLIF("counterpartyName", ''), 'Pasangan'),
         "debtStatus" = 'UNPAID', "settlementWalletId" = NULL, "settlementProofKey" = NULL
       WHERE t."coupleSpaceId" = ?1 AND t."counterpartyUserId" IS NOT NULL AND ${UNSETTLED}`
    ),
    run(
      `UPDATE "Transaction" SET "coupleSpaceId" = NULL, "isCoupleShared" = 0, "updatedAt" = ?2
       WHERE "coupleSpaceId" = ?1`,
      now
    ),
    run(`DELETE FROM "CoupleMember" WHERE "coupleSpaceId" = ?1`),
    run(`DELETE FROM "CoupleSpace" WHERE "id" = ?1`),
  ]);
  return space.name;
}
