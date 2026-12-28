import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  PUBLIC_FRIEND_SELECT,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { friendActionSchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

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

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, { id }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      context.params,
      readJsonBody(request),
    ]);
    const parsed = friendActionSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const existing = await timing.measure("db_read", () =>
      prisma.friendship.findUnique({
        where: { id },
      })
    );

    if (!existing) {
      throw new ApiError(404, "Permintaan pertemanan tidak ditemukan.");
    }
    if (existing.friendUserId !== user.id) {
      throw new ApiError(
        403,
        "Hanya penerima permintaan yang dapat menerima atau menolak."
      );
    }
    if (existing.status !== "PENDING") {
      throw new ApiError(400, "Permintaan pertemanan ini sudah diproses.");
    }

    if (parsed.action === "REJECT") {
      await timing.measure("db_reject", () =>
        prisma.friendship.delete({ where: { id } })
      );
      stopTotal();
      return withTimingJson({ ok: true, status: "REJECTED", id }, timing);
    }

    const accepted = await timing.measure("db_accept", () =>
      prisma.friendship.update({
        where: { id },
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
        ok: true,
        status: "ACCEPTED",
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
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, { id }] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      context.params,
    ]);

    const prisma = createPrismaClient(env.DB);
    const existing = await timing.measure("db_read", () =>
      prisma.friendship.findUnique({
        where: { id },
      })
    );

    if (!existing) {
      throw new ApiError(404, "Relasi pertemanan tidak ditemukan.");
    }
    if (existing.userId !== user.id && existing.friendUserId !== user.id) {
      throw new ApiError(
        403,
        "Kamu tidak memiliki izin untuk menghapus relasi pertemanan ini."
      );
    }

    await timing.measure("db_delete", () =>
      prisma.friendship.delete({ where: { id } })
    );

    stopTotal();
    return withTimingJson({ ok: true, deleted: true, id }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
