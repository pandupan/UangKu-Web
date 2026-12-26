import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  PROFILE_USER_SELECT,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { updateProfileSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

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
  try {
    const { user } = await requireSession(request);
    const prisma = createPrismaClient(env.DB);

    const [profile, linkedProviders] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: PROFILE_USER_SELECT,
      }),
      loadLinkedProviders(prisma, user.id),
    ]);

    if (!profile) {
      throw new ApiError(404, "Profil pengguna tidak ditemukan.");
    }

    return Response.json({ user: profile, linkedProviders });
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
    const [updated, linkedProviders] = await Promise.all([
      prisma.user.update({
        where: { id: user.id },
        data: {
          ...(parsed.name === undefined ? {} : { name: parsed.name }),
          ...(parsed.image === undefined ? {} : { image: parsed.image }),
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
    ]);

    return Response.json({ user: updated, linkedProviders });
  } catch (error) {
    return handleApiError(error);
  }
}
