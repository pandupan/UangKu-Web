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
import { createPrismaClient } from "@/lib/prisma";

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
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

    await prisma.coupleMember.create({
      data: {
        coupleSpaceId: space.id,
        userId: user.id,
        role: "PARTNER",
      },
    });

    const updatedSpace = await prisma.coupleSpace.findUnique({
      where: { id: space.id },
      include: {
        members: {
          include: { user: { select: PUBLIC_USER_SELECT } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    return Response.json({ space: updatedSpace });
  } catch (error) {
    return handleApiError(error);
  }
}
