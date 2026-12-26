import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { updateCategorySchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = updateCategorySchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const existing = await prisma.category.findUnique({ where: { id } });

    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }

    if (parsed.name && parsed.name !== existing.name) {
      const duplicate = await prisma.category.findUnique({
        where: {
          userId_name_kind: {
            userId: user.id,
            name: parsed.name,
            kind: existing.kind,
          },
        },
      });
      if (duplicate) {
        throw new ApiError(
          409,
          `Kategori "${parsed.name}" sudah ada untuk tipe ini.`
        );
      }
    }

    const updated = await prisma.category.update({
      where: { id },
      data: {
        ...(parsed.name === undefined ? {} : { name: parsed.name }),
        ...(parsed.icon === undefined ? {} : { icon: parsed.icon }),
        ...(parsed.color === undefined ? {} : { color: parsed.color }),
      },
    });

    return Response.json({ category: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const prisma = createPrismaClient(env.DB);

    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }

    await prisma.category.delete({ where: { id } });
    return Response.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
