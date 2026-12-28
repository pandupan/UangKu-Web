import { env } from "cloudflare:workers";
import {
  ApiError,
  getUserActiveCoupleSpace,
  handleApiError,
  PUBLIC_USER_SELECT,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { joinCoupleSpaceSchema } from "@/lib/api-types";
import { formatD1Timestamp } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";
import {
  checkRateLimit,
  rateLimitResponse,
  withPrivateNoStore,
} from "@/lib/rate-limit";

const COUPLE_JOIN_LIMIT = 10;
const COUPLE_JOIN_WINDOW_MS = 60_000;

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const rate = await checkRateLimit({
      key: `couple:join:${user.id}`,
      limit: COUPLE_JOIN_LIMIT,
      windowMs: COUPLE_JOIN_WINDOW_MS,
    });
    if (!rate.allowed) {
      return rateLimitResponse(
        rate.retryAfterSec,
        "Terlalu banyak percobaan gabung Ruang Pasangan. Tunggu sebentar ya."
      );
    }

    const body = await readJsonBody(request);
    const parsed = joinCoupleSpaceSchema.parse(body);

    const inviteCode = parsed.inviteCode.trim().toUpperCase();
    const prisma = createPrismaClient(env.DB);

    const existingActive = await getUserActiveCoupleSpace(prisma, user.id);
    if (existingActive) {
      throw new ApiError(
        409,
        "Kamu sudah bergabung di Ruang Pasangan aktif lainnya."
      );
    }

    const space = await prisma.coupleSpace.findUnique({
      where: { inviteCode },
      include: {
        members: {
          include: { user: { select: PUBLIC_USER_SELECT } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    if (space?.status !== "ACTIVE") {
      throw new ApiError(
        404,
        "Kode undangan tidak ditemukan atau Ruang Pasangan sudah diarsipkan."
      );
    }

    if (space.members.some((member) => member.userId === user.id)) {
      throw new ApiError(409, "Kamu sudah menjadi anggota Ruang Pasangan ini.");
    }

    if (space.members.length >= 2) {
      throw new ApiError(
        409,
        "Ruang Pasangan ini sudah penuh (maksimal 2 anggota)."
      );
    }

    // Atomic conditional insert prevents concurrent joins exceeding 2 members.
    const insertResult = await env.DB.prepare(
      'INSERT INTO "CoupleMember" ("id", "coupleSpaceId", "userId", "role", "joinedAt") SELECT ?, ?, ?, \'PARTNER\', ? WHERE (SELECT COUNT(*) FROM "CoupleMember" WHERE "coupleSpaceId" = ?) < 2 AND NOT EXISTS (SELECT 1 FROM "CoupleMember" WHERE "coupleSpaceId" = ? AND "userId" = ?)'
    )
      .bind(
        crypto.randomUUID(),
        space.id,
        user.id,
        formatD1Timestamp(),
        space.id,
        space.id,
        user.id
      )
      .run();

    if ((insertResult.meta?.changes ?? 0) !== 1) {
      throw new ApiError(
        409,
        "Ruang Pasangan ini sudah penuh (maksimal 2 anggota)."
      );
    }

    const updatedSpace = await prisma.coupleSpace.findUnique({
      where: { id: space.id },
      include: {
        members: {
          include: { user: { select: PUBLIC_USER_SELECT } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    return withPrivateNoStore(Response.json({ space: updatedSpace }));
  } catch (error) {
    return withPrivateNoStore(handleApiError(error));
  }
}
