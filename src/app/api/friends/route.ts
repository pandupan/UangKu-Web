import { env } from "cloudflare:workers";
import {
  ApiError,
  computeFriendBalances,
  ensureUserFriendCode,
  handleApiError,
  requireSession,
  serializeTransaction,
  withTimingJson,
} from "@/lib/api-helpers";
import {
  applyPrivateNoStore,
  SAFE_FRIEND_SELECT,
  ServerTiming,
  TRANSACTION_LIST_SELECT,
} from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

type LookupRelation =
  "SELF" | "NONE" | "PENDING_OUT" | "PENDING_IN" | "ACCEPTED";

function toPublicFriendUser(user: {
  friendCode: string | null;
  id: string;
  image: string | null;
  name: string;
}) {
  return {
    id: user.id,
    name: user.name,
    image: user.image,
    friendCode: user.friendCode,
  };
}

async function handleFriendLookup(params: {
  prisma: ReturnType<typeof createPrismaClient>;
  rawLookup: string;
  timing: ServerTiming;
  userId: string;
}) {
  const { prisma, rawLookup, timing, userId } = params;
  const lookupCode = rawLookup.trim().toUpperCase();
  if (!lookupCode) {
    throw new ApiError(400, "Kode teman wajib diisi.");
  }

  const candidate = await timing.measure("db_lookup", () =>
    prisma.user.findUnique({
      where: { friendCode: lookupCode },
      select: SAFE_FRIEND_SELECT,
    })
  );

  if (!candidate) {
    throw new ApiError(404, "Pengguna dengan kode teman ini tidak ditemukan.");
  }

  if (candidate.id === userId) {
    return {
      candidate: toPublicFriendUser(candidate),
      relation: "SELF" as LookupRelation,
    };
  }

  const existing = await timing.measure("db_relation", () =>
    prisma.friendship.findFirst({
      where: {
        OR: [
          { userId, friendUserId: candidate.id },
          { userId: candidate.id, friendUserId: userId },
        ],
      },
      select: { userId: true, status: true },
    })
  );

  let relation: LookupRelation = "NONE";
  if (existing) {
    if (existing.status === "ACCEPTED") {
      relation = "ACCEPTED";
    } else {
      relation = existing.userId === userId ? "PENDING_OUT" : "PENDING_IN";
    }
  }

  return {
    candidate: toPublicFriendUser(candidate),
    relation,
  };
}

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const prisma = createPrismaClient(env.DB);
    const url = new URL(request.url);
    const rawLookup = url.searchParams.get("lookup");

    if (rawLookup !== null) {
      const rateLimit = await checkRateLimit({
        key: `friends-lookup:${user.id}`,
        limit: 20,
        windowMs: 60_000,
      });
      if (!rateLimit.allowed) {
        stopTotal();
        return timing.apply(rateLimitResponse(rateLimit.retryAfterSec));
      }
      const lookupPayload = await handleFriendLookup({
        prisma,
        rawLookup,
        timing,
        userId: user.id,
      });
      stopTotal();
      return withTimingJson(lookupPayload, timing);
    }

    const [
      myFriendCode,
      friendships,
      userUnsettledRows,
      pendingCounterpartyRows,
    ] = await timing.measure("db", () =>
      Promise.all([
        ensureUserFriendCode(env.DB, user.id),
        prisma.friendship.findMany({
          where: {
            OR: [{ userId: user.id }, { friendUserId: user.id }],
          },
          select: {
            id: true,
            userId: true,
            friendUserId: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            user: { select: SAFE_FRIEND_SELECT },
            friendUser: { select: SAFE_FRIEND_SELECT },
          },
          orderBy: { updatedAt: "desc" },
        }),
        prisma.transaction.findMany({
          where: {
            userId: user.id,
            coupleSpaceId: null,
            type: { in: ["DEBT", "RECEIVABLE"] },
            debtStatus: { in: ["UNPAID", "PENDING_CONFIRMATION"] },
            counterpartyUserId: { not: null },
          },
          select: TRANSACTION_LIST_SELECT,
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        }),
        prisma.transaction.findMany({
          where: {
            coupleSpaceId: null,
            counterpartyUserId: user.id,
            userId: { not: user.id },
            type: { in: ["DEBT", "RECEIVABLE"] },
            debtStatus: "PENDING_CONFIRMATION",
          },
          select: TRANSACTION_LIST_SELECT,
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        }),
      ])
    );

    const acceptedRows = friendships.filter((row) => row.status === "ACCEPTED");
    const friendUsers = acceptedRows.map((row) =>
      row.userId === user.id ? row.friendUser : row.user
    );
    const balances = computeFriendBalances(
      userUnsettledRows,
      friendUsers.map((friend) => friend.id)
    );

    const unsettledDebts = userUnsettledRows.map((tx) =>
      serializeTransaction(tx)
    );

    const ownPending = userUnsettledRows.filter(
      (tx) => tx.debtStatus === "PENDING_CONFIRMATION"
    );
    const coveredIds = new Set(ownPending.map((tx) => tx.id));
    const coveredLinks = new Set(
      ownPending.flatMap((tx) =>
        tx.linkedTransactionId ? [tx.linkedTransactionId] : []
      )
    );
    const extraCounterpartyPending = pendingCounterpartyRows.filter(
      (tx) =>
        !(
          coveredIds.has(tx.id) ||
          coveredLinks.has(tx.id) ||
          (tx.linkedTransactionId && coveredIds.has(tx.linkedTransactionId))
        )
    );
    const pendingConfirmations = [
      ...ownPending.map((tx) => serializeTransaction(tx)),
      ...extraCounterpartyPending.map((tx) => serializeTransaction(tx)),
    ];

    const friends = acceptedRows.map((row) => {
      const other = row.userId === user.id ? row.friendUser : row.user;
      const summary = balances.get(other.id) ?? {
        debtTotal: 0,
        receivableTotal: 0,
        netBalance: 0,
      };
      return {
        friendshipId: row.id,
        user: toPublicFriendUser(other),
        netBalance: summary.netBalance,
        debtTotal: summary.debtTotal,
        receivableTotal: summary.receivableTotal,
        acceptedAt: row.updatedAt,
      };
    });

    const incomingRequests = friendships
      .filter((row) => row.status === "PENDING" && row.friendUserId === user.id)
      .map((row) => ({
        friendshipId: row.id,
        user: toPublicFriendUser(row.user),
        createdAt: row.createdAt,
      }));

    const outgoingRequests = friendships
      .filter((row) => row.status === "PENDING" && row.userId === user.id)
      .map((row) => ({
        friendshipId: row.id,
        user: toPublicFriendUser(row.friendUser),
        createdAt: row.createdAt,
      }));

    stopTotal();
    return withTimingJson(
      {
        myFriendCode,
        myInvitePath: `/friends?add=${myFriendCode}`,
        friends,
        incomingRequests,
        outgoingRequests,
        pendingConfirmations,
        unsettledDebts,
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
