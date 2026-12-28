import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { updateCategorySchema } from "@/lib/api-types";
import { ServerTiming } from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, { id }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      context.params,
      readJsonBody(request),
    ]);
    const parsed = updateCategorySchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const existing = await timing.measure("db_read", () =>
      prisma.category.findUnique({ where: { id } })
    );

    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }

    const nextName = parsed.name;
    if (nextName && nextName !== existing.name) {
      const duplicate = await timing.measure("db_check", () =>
        prisma.category.findUnique({
          where: {
            userId_name_kind: {
              userId: user.id,
              name: nextName,
              kind: existing.kind,
            },
          },
        })
      );
      if (duplicate) {
        throw new ApiError(
          409,
          `Kategori "${nextName}" sudah ada untuk tipe ini.`
        );
      }
    }

    const updated = await timing.measure("db_update", () =>
      prisma.category.update({
        where: { id },
        data: {
          ...(parsed.name === undefined ? {} : { name: parsed.name }),
          ...(parsed.icon === undefined ? {} : { icon: parsed.icon }),
          ...(parsed.color === undefined ? {} : { color: parsed.color }),
        },
      })
    );

    stopTotal();
    return withTimingJson({ category: updated }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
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
      prisma.category.findUnique({ where: { id } })
    );
    if (!existing || existing.userId !== user.id) {
      throw new ApiError(404, "Kategori tidak ditemukan.");
    }

    await timing.measure("db_delete", () =>
      prisma.category.delete({ where: { id } })
    );
    stopTotal();
    return withTimingJson({ deleted: true, id }, timing);
  } catch (error) {
    stopTotal();
    return timing.apply(handleApiError(error));
  }
}
