import { env } from "cloudflare:workers";
import {
  ApiError,
  buildCoupleLeaveStatements,
  getUserActiveCoupleSpace,
  handleApiError,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { executeD1Batch, ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const prisma = createPrismaClient(env.DB);

    const activeSpace = await timing.measure("db_space", () =>
      getUserActiveCoupleSpace(prisma, user.id)
    );
    if (!activeSpace) {
      throw new ApiError(404, "Kamu tidak memiliki Ruang Pasangan aktif.");
    }

    const memberIds = activeSpace.members.map((member) => member.userId);
    const statements = buildCoupleLeaveStatements(env.DB, {
      spaceId: activeSpace.id,
      memberIds,
    });

    await timing.measure("db_batch", () => executeD1Batch(env.DB, statements));

    stopTotal();
    return withTimingJson(
      { ok: true, unlinkedSpaceName: activeSpace.name },
      timing
    );
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
