import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  PUBLIC_FRIEND_SELECT,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { friendRequestSchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const FRIEND_REQUEST_LIMIT = 15;
const FRIEND_REQUEST_WINDOW_MS = 60_000;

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

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const rate = await checkRateLimit({
      key: `friends:request:${user.id}`,
      limit: FRIEND_REQUEST_LIMIT,
      windowMs: FRIEND_REQUEST_WINDOW_MS,
    });
    if (!rate.allowed) {
      stopTotal();
      return timing.apply(
        rateLimitResponse(
          rate.retryAfterSec,
          "Terlalu banyak permintaan pertemanan dalam satu menit. Tunggu sebentar ya."
        )
      );
    }

    const parsed = friendRequestSchema.parse(body);
    const normalizedCode = parsed.friendCode.trim().toUpperCase();

    const prisma = createPrismaClient(env.DB);
    const target = await timing.measure("db_target", () =>
      prisma.user.findUnique({
        where: { friendCode: normalizedCode },
        select: PUBLIC_FRIEND_SELECT,
      })
    );

    if (!target) {
      throw new ApiError(
        404,
        "Pengguna dengan kode teman ini tidak ditemukan."
      );
    }
    if (target.id === user.id) {
      throw new ApiError(400, "Kamu tidak bisa menambahkan diri sendiri.");
    }

    const existing = await timing.measure("db_check", () =>
      prisma.friendship.findFirst({
        where: {
          OR: [
            { userId: user.id, friendUserId: target.id },
            { userId: target.id, friendUserId: user.id },
          ],
        },
        include: {
          user: { select: PUBLIC_FRIEND_SELECT },
          friendUser: { select: PUBLIC_FRIEND_SELECT },
        },
      })
    );

    if (existing) {
      if (existing.status === "ACCEPTED") {
        throw new ApiError(409, "Kamu sudah berteman dengan pengguna ini.");
      }

      if (existing.userId === user.id) {
        throw new ApiError(
          409,
          "Permintaan pertemanan sudah dikirim sebelumnya."
        );
      }

      const accepted = await timing.measure("db_accept", () =>
        prisma.friendship.update({
          where: { id: existing.id },
          data: { status: "ACCEPTED" },
          include: {
            user: { select: PUBLIC_FRIEND_SELECT },
            friendUser: { select: PUBLIC_FRIEND_SELECT },
          },
        })
      );

      stopTotal();
      return withTimingJson(
        {
          status: "ACCEPTED",
          autoAccepted: true,
          friendship: {
            id: accepted.id,
            status: accepted.status,
            user: toPublicFriendUser(accepted.user),
            friendUser: toPublicFriendUser(accepted.friendUser),
            createdAt: accepted.createdAt,
            updatedAt: accepted.updatedAt,
          },
        },
        timing
      );
    }

    const created = await timing.measure("db_create", () =>
      prisma.friendship.create({
        data: {
          userId: user.id,
          friendUserId: target.id,
          status: "PENDING",
        },
        include: {
          user: { select: PUBLIC_FRIEND_SELECT },
          friendUser: { select: PUBLIC_FRIEND_SELECT },
        },
      })
    );

    stopTotal();
    return withTimingJson(
      {
        status: "PENDING",
        friendship: {
          id: created.id,
          status: created.status,
          user: toPublicFriendUser(created.user),
          friendUser: toPublicFriendUser(created.friendUser),
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
      },
      timing,
      { status: 201 }
    );
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
