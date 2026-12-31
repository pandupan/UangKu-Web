import { generateInviteCode } from "./accounting";
import type { FriendRef } from "./columns";
import { friendJson } from "./columns";
import type { Query } from "./d1";
import {
  formatD1Timestamp,
  query,
  readAll,
  toIsoString,
  updateRow,
  writeAll,
} from "./d1";
import { ApiError } from "./http";
import { UNSETTLED } from "./sql";
import { NEWEST_FIRST, transactionsQuery } from "./transactions/rows";

const CODE_ATTEMPTS = 5;

type FriendRelation =
  "ACCEPTED" | "NONE" | "PENDING_IN" | "PENDING_OUT" | "SELF";

interface Friendship {
  createdAt: string;
  friendUser: FriendRef;
  id: string;
  status: "ACCEPTED" | "PENDING";
  updatedAt: string;
  user: FriendRef;
}

/** Pertemanan pengguna: yang mengajukan ada di `user`, penerimanya di `friendUser`. */
export function friendshipsQuery(
  db: D1Database,
  userId: string,
  id: string | null = null
): Query<Friendship[]> {
  return query(
    db
      .prepare(
        `SELECT f."id", f."status", f."createdAt", f."updatedAt",
           ${friendJson("u")} AS "user", ${friendJson("fu")} AS "friendUser"
         FROM "Friendship" f JOIN "user" u ON u."id" = f."userId"
         JOIN "user" fu ON fu."id" = f."friendUserId"
         WHERE (f."userId" = ?1 OR f."friendUserId" = ?1) AND (?2 IS NULL OR f."id" = ?2)
         ORDER BY f."updatedAt" DESC`
      )
      .bind(userId, id),
    (rows: (Friendship & { friendUser: string; user: string })[]) =>
      rows.map((row) => ({
        ...row,
        user: JSON.parse(row.user),
        friendUser: JSON.parse(row.friendUser),
        createdAt: toIsoString(row.createdAt),
        updatedAt: toIsoString(row.updatedAt),
      }))
  );
}

/** Kode Teman pengguna. Akun lama yang belum punya dibuatkan saat itu juga. */
export async function ensureFriendCode(
  db: D1Database,
  userId: string
): Promise<string> {
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: kode baru hanya dicoba bila kode sebelumnya sudah dipakai orang lain
    const [, { results }] = await db.batch<{ friendCode: string | null }>([
      db
        .prepare(
          `UPDATE OR IGNORE "user" SET "friendCode" = ? WHERE "id" = ? AND "friendCode" IS NULL`
        )
        .bind(generateInviteCode(), userId),
      db.prepare(`SELECT "friendCode" FROM "user" WHERE "id" = ?`).bind(userId),
    ]);
    if (results[0]?.friendCode) {
      return results[0].friendCode;
    }
  }
  throw new ApiError(500, "Kode Teman belum bisa dibuat. Coba lagi.");
}

/** Isi halaman Teman: daftar teman, permintaan, dan hutang piutang dengan mereka. */
export async function getFriendsPage(db: D1Database, userId: string) {
  const { friendCodes, friendships, unsettled } = await readAll(db, {
    friendCodes: query(
      db.prepare(`SELECT "friendCode" FROM "user" WHERE "id" = ?`).bind(userId),
      (rows: { friendCode: string | null }[]) => rows
    ),
    friendships: friendshipsQuery(db, userId),
    unsettled: transactionsQuery(
      db,
      `t."userId" = ?1 AND t."coupleSpaceId" IS NULL AND t."counterpartyUserId" IS NOT NULL
         AND ${UNSETTLED} ORDER BY ${NEWEST_FIRST}`,
      userId
    ),
  });
  const myFriendCode =
    friendCodes[0]?.friendCode ?? (await ensureFriendCode(db, userId));
  const totalOwed = (type: "DEBT" | "RECEIVABLE", friendId: string) =>
    unsettled
      .filter((tx) => tx.type === type && tx.counterpartyUserId === friendId)
      .reduce((total, tx) => total + tx.amount, 0);
  const pending = friendships.filter(({ status }) => status === "PENDING");

  return {
    myFriendCode,
    myInvitePath: `/friends?add=${myFriendCode}`,
    friends: friendships
      .filter(({ status }) => status === "ACCEPTED")
      .map(({ friendUser, id, updatedAt, user }) => {
        const friend = user.id === userId ? friendUser : user;
        const debtTotal = totalOwed("DEBT", friend.id);
        const receivableTotal = totalOwed("RECEIVABLE", friend.id);
        return {
          friendshipId: id,
          user: friend,
          netBalance: receivableTotal - debtTotal,
          debtTotal,
          receivableTotal,
          acceptedAt: updatedAt,
        };
      }),
    incomingRequests: pending
      .filter(({ friendUser }) => friendUser.id === userId)
      .map(({ createdAt, id, user }) => ({
        friendshipId: id,
        user,
        createdAt,
      })),
    outgoingRequests: pending
      .filter(({ user }) => user.id === userId)
      .map(({ createdAt, friendUser, id }) => ({
        friendshipId: id,
        user: friendUser,
        createdAt,
      })),
    pendingConfirmations: unsettled.filter(
      ({ debtStatus }) => debtStatus === "PENDING_CONFIRMATION"
    ),
    unsettledDebts: unsettled,
  };
}

/** Mencari pengguna lewat Kode Teman beserta hubungannya dengan pengguna yang masuk. */
export async function lookupFriend(
  db: D1Database,
  userId: string,
  friendCode: string
): Promise<{
  candidate: FriendRef;
  friendshipId: string | null;
  relation: FriendRelation;
}> {
  const row = await db
    .prepare(
      `SELECT ${friendJson("u")} AS "candidate", f."id" AS "friendshipId",
         CASE WHEN u."id" = ?1 THEN 'SELF' WHEN f."id" IS NULL THEN 'NONE'
           WHEN f."status" = 'ACCEPTED' THEN 'ACCEPTED'
           WHEN f."userId" = ?1 THEN 'PENDING_OUT' ELSE 'PENDING_IN' END AS "relation"
       FROM "user" u LEFT JOIN "Friendship" f
         ON (f."userId" = ?1 AND f."friendUserId" = u."id")
         OR (f."friendUserId" = ?1 AND f."userId" = u."id")
       WHERE u."friendCode" = ?2`
    )
    .bind(userId, friendCode.trim().toUpperCase())
    .first<{
      candidate: string;
      friendshipId: string | null;
      relation: FriendRelation;
    }>();
  if (!row) {
    throw new ApiError(404, "Pengguna dengan kode teman ini tidak ditemukan.");
  }
  return { ...row, candidate: JSON.parse(row.candidate) };
}

/** Menulis lalu membaca pertemanannya. Null bila tidak ada yang berubah. */
async function writeFriendship(
  db: D1Database,
  userId: string,
  id: string,
  statement: D1PreparedStatement
): Promise<Friendship | null> {
  const saved = friendshipsQuery(db, userId, id);
  const [written, result] = await writeAll(db, [statement, saved.statement]);
  return written.meta.changes === 0
    ? null
    : (saved.read(result.results as never[])[0] ?? null);
}

const acceptFriendship = (db: D1Database, userId: string, id: string) =>
  writeFriendship(
    db,
    userId,
    id,
    updateRow(
      db,
      "Friendship",
      { id },
      { status: "ACCEPTED", updatedAt: formatD1Timestamp() }
    )
  );

/**
 * Mengajukan pertemanan. Bila orangnya sudah lebih dulu mengajukan, permintaan
 * itu langsung diterima.
 */
export async function requestFriend(
  db: D1Database,
  userId: string,
  friendCode: string
): Promise<{ autoAccepted: boolean; friendship: Friendship }> {
  const { candidate, friendshipId, relation } = await lookupFriend(
    db,
    userId,
    friendCode
  );
  if (relation === "SELF") {
    throw new ApiError(400, "Kamu tidak bisa menambahkan diri sendiri.");
  }
  if (relation === "ACCEPTED") {
    throw new ApiError(409, "Kamu sudah berteman dengan pengguna ini.");
  }
  if (relation === "PENDING_OUT") {
    throw new ApiError(409, "Permintaan pertemanan sudah dikirim sebelumnya.");
  }

  const id = friendshipId ?? crypto.randomUUID();
  const friendship = friendshipId
    ? await acceptFriendship(db, userId, id)
    : await writeFriendship(
        db,
        userId,
        id,
        db
          .prepare(
            `INSERT INTO "Friendship" ("id", "userId", "friendUserId", "status", "createdAt", "updatedAt")
             SELECT ?1, ?2, ?3, 'PENDING', ?4, ?4 WHERE NOT EXISTS (
               SELECT 1 FROM "Friendship" WHERE ("userId" = ?2 AND "friendUserId" = ?3)
                 OR ("userId" = ?3 AND "friendUserId" = ?2))`
          )
          .bind(id, userId, candidate.id, formatD1Timestamp())
      );
  // Hubungannya berubah di antara baca dan tulis, jadi nilai ulang dari awal.
  return friendship
    ? { autoAccepted: relation === "PENDING_IN", friendship }
    : requestFriend(db, userId, friendCode);
}

export async function answerFriendRequest(
  db: D1Database,
  userId: string,
  id: string,
  action: "ACCEPT" | "REJECT"
): Promise<Friendship | null> {
  const { friendships } = await readAll(db, {
    friendships: friendshipsQuery(db, userId, id),
  });
  const [existing] = friendships;
  if (!existing) {
    throw new ApiError(404, "Permintaan pertemanan tidak ditemukan.");
  }
  if (existing.friendUser.id !== userId) {
    throw new ApiError(
      403,
      "Hanya penerima permintaan yang dapat menerima atau menolak."
    );
  }
  if (existing.status !== "PENDING") {
    throw new ApiError(400, "Permintaan pertemanan ini sudah diproses.");
  }
  if (action === "REJECT") {
    await removeFriendship(db, userId, id);
    return null;
  }
  return acceptFriendship(db, userId, id);
}

export async function removeFriendship(
  db: D1Database,
  userId: string,
  id: string
): Promise<void> {
  const { meta } = await db
    .prepare(
      `DELETE FROM "Friendship" WHERE "id" = ?1 AND ("userId" = ?2 OR "friendUserId" = ?2)`
    )
    .bind(id, userId)
    .run();
  if (meta.changes === 0) {
    throw new ApiError(404, "Relasi pertemanan tidak ditemukan.");
  }
}
