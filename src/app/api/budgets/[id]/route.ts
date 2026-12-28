import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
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
      prisma.budget.findUnique({ where: { id } })
    );
    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Anggaran tidak ditemukan.");
    }

    await timing.measure("db_delete", () =>
      prisma.budget.delete({ where: { id } })
    );
    stopTotal();
    return withTimingJson({ deleted: true, id }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
