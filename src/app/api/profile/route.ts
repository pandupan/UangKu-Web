import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  PUBLIC_USER_SELECT,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { updateProfileSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const prisma = createPrismaClient(env.DB);

    const profile = await prisma.user.findUnique({
      where: { id: user.id },
      select: PUBLIC_USER_SELECT,
    });

    if (!profile) {
      throw new ApiError(404, "Profil pengguna tidak ditemukan.");
    }

    return Response.json({ user: profile });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const body = await readJsonBody(request);
    const parsed = updateProfileSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(parsed.name === undefined ? {} : { name: parsed.name }),
        ...(parsed.image === undefined ? {} : { image: parsed.image }),
      },
      select: PUBLIC_USER_SELECT,
    });

    return Response.json({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
