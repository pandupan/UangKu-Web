import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  readJsonBody,
  requireSession,
  withTimingJson,
} from "@/lib/api-helpers";
import { categoryKindSchema, createCategorySchema } from "@/lib/api-types";
import {
  applyPrivateNoStore,
  CATEGORY_ITEM_SELECT,
  ServerTiming,
} from "@/lib/perf";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const { user } = await timing.measure("auth", () =>
      requireSession(request)
    );
    const url = new URL(request.url);
    const kindParam = url.searchParams.get("kind");

    const kind = kindParam ? categoryKindSchema.parse(kindParam) : undefined;
    const prisma = createPrismaClient(env.DB);

    const categories = await timing.measure("db", () =>
      prisma.category.findMany({
        where: {
          userId: user.id,
          ...(kind ? { kind } : {}),
        },
        select: CATEGORY_ITEM_SELECT,
        orderBy: [{ kind: "asc" }, { name: "asc" }],
      })
    );

    stopTotal();
    return withTimingJson({ categories }, timing);
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}

export async function POST(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [{ user }, body] = await Promise.all([
      timing.measure("auth", () => requireSession(request)),
      readJsonBody(request),
    ]);
    const parsed = createCategorySchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const duplicate = await timing.measure("db_check", () =>
      prisma.category.findUnique({
        where: {
          userId_name_kind: {
            userId: user.id,
            name: parsed.name,
            kind: parsed.kind,
          },
        },
        select: { id: true },
      })
    );

    if (duplicate) {
      throw new ApiError(
        409,
        `Kategori "${parsed.name}" sudah ada untuk tipe ini.`
      );
    }

    const category = await timing.measure("db_create", () =>
      prisma.category.create({
        data: {
          userId: user.id,
          name: parsed.name,
          kind: parsed.kind,
          icon: parsed.icon ?? "tag",
          color:
            parsed.color ?? (parsed.kind === "INCOME" ? "#8AE8A8" : "#FFD54F"),
          isDefault: false,
        },
        select: CATEGORY_ITEM_SELECT,
      })
    );

    stopTotal();
    return withTimingJson({ category }, timing, { status: 201 });
  } catch (error) {
    stopTotal();
    return applyPrivateNoStore(timing.apply(handleApiError(error)));
  }
}
