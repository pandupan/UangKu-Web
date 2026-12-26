import { env } from "cloudflare:workers";
import {
  ApiError,
  getUserActiveCoupleSpace,
  handleApiError,
  PUBLIC_USER_SELECT,
  requireSession,
} from "@/lib/api-helpers";
import { createPrismaClient } from "@/lib/prisma";

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const prisma = createPrismaClient(env.DB);

    const activeSpace = await getUserActiveCoupleSpace(prisma, user.id);
    if (!activeSpace) {
      throw new ApiError(404, "Kamu tidak memiliki Ruang Pasangan aktif.");
    }

    const archivedSpace = await prisma.coupleSpace.update({
      where: { id: activeSpace.id },
      data: {
        status: "ARCHIVED",
        archivedAt: new Date(),
      },
      include: {
        members: {
          include: { user: { select: PUBLIC_USER_SELECT } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });

    return Response.json({ archivedSpace });
  } catch (error) {
    return handleApiError(error);
  }
}
