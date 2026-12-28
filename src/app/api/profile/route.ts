import { env } from "cloudflare:workers";
import {
  ApiError,
  ensureUserFriendCode,
  handleApiError,
  PROFILE_USER_SELECT,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { updateProfileSchema } from "@/lib/api-types";
import { applyPrivateNoStore, ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";
import { parseSafeStorageKey } from "@/lib/rate-limit";

function validateProfileImage(
  image: string | null | undefined,
  userId: string
): string | null | undefined {
  if (image === undefined || image === null) {
    return image;
  }
  const trimmed = image.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith("https://")) {
    try {
      const parsedUrl = new URL(trimmed);
      if (parsedUrl.protocol === "https:") {
        return trimmed;
      }
    } catch (error) {
      throw new ApiError(400, "Tautan foto profil tidak valid.", undefined, {
        cause: error,
      });
    }
  }
  const normalizedKey = trimmed.startsWith("/api/files/")
    ? trimmed.slice("/api/files/".length)
    : trimmed;
  const parsedKey = parseSafeStorageKey(normalizedKey.split("/"));
  if (
    parsedKey &&
    parsedKey.folder === "avatars" &&
    parsedKey.ownerId === userId
  ) {
    return trimmed;
  }
  throw new ApiError(400, "Tautan foto profil tidak valid.");
}

async function loadLinkedProviders(
  prisma: ReturnType<typeof createPrismaClient>,
  userId: string
): Promise<string[]> {
  const accounts = await prisma.account.findMany({
    where: { userId },
    select: { providerId: true },
  });
  return Array.from(new Set(accounts.map((account) => account.providerId)));
}

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const prisma = createPrismaClient(env.DB);

    const [profile, linkedProviders] = await timing.measure("db", () =>
      Promise.all([
        prisma.user.findUnique({
          where: { id: user.id },
          select: PROFILE_USER_SELECT,
        }),
        loadLinkedProviders(prisma, user.id),
      ])
    );

    if (!profile) {
      throw new ApiError(404, "Profil pengguna tidak ditemukan.");
    }

    const friendCode =
      profile.friendCode ??
      (await timing.measure("db_friend_code", () =>
        ensureUserFriendCode(env.DB, user.id)
      ));

    stopTotal();
    return withTimingJson(
      {
        user: { ...profile, friendCode },
        linkedProviders,
      },
      timing
    );
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const parsed = updateProfileSchema.parse(body);
    const validatedImage = validateProfileImage(parsed.image, user.id);

    const prisma = createPrismaClient(env.DB);
    const [updated, linkedProviders] = await timing.measure("db", () =>
      Promise.all([
        prisma.user.update({
          where: { id: user.id },
          data: {
            ...(parsed.name === undefined ? {} : { name: parsed.name }),
            ...(validatedImage === undefined ? {} : { image: validatedImage }),
            ...(parsed.emailWeeklyRecap === undefined
              ? {}
              : { emailWeeklyRecap: parsed.emailWeeklyRecap }),
            ...(parsed.emailMonthlyRecap === undefined
              ? {}
              : { emailMonthlyRecap: parsed.emailMonthlyRecap }),
          },
          select: PROFILE_USER_SELECT,
        }),
        loadLinkedProviders(prisma, user.id),
      ])
    );

    stopTotal();
    return withTimingJson({ user: updated, linkedProviders }, timing);
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
