import { env } from "cloudflare:workers";
import { ApiError, handleApiError, requireSession } from "@/lib/api-helpers";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const prisma = createPrismaClient(env.DB);

    const existing = await prisma.budget.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Anggaran tidak ditemukan.");
    }

    await prisma.budget.delete({ where: { id } });
    return Response.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
