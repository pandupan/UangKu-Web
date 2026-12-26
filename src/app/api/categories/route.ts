import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { categoryKindSchema, createCategorySchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const url = new URL(request.url);
    const kindParam = url.searchParams.get("kind");

    const kind = kindParam ? categoryKindSchema.parse(kindParam) : undefined;
    const prisma = createPrismaClient(env.DB);

    const categories = await prisma.category.findMany({
      where: {
        userId: user.id,
        ...(kind ? { kind } : {}),
      },
      orderBy: [{ kind: "asc" }, { name: "asc" }],
    });

    return Response.json({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const body = await readJsonBody(request);
    const parsed = createCategorySchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const duplicate = await prisma.category.findUnique({
      where: {
        userId_name_kind: {
          userId: user.id,
          name: parsed.name,
          kind: parsed.kind,
        },
      },
    });

    if (duplicate) {
      throw new ApiError(
        409,
        `Kategori "${parsed.name}" sudah ada untuk tipe ini.`
      );
    }

    const category = await prisma.category.create({
      data: {
        userId: user.id,
        name: parsed.name,
        kind: parsed.kind,
        icon: parsed.icon ?? "tag",
        color:
          parsed.color ?? (parsed.kind === "INCOME" ? "#8AE8A8" : "#FFD54F"),
        isDefault: false,
      },
    });

    return Response.json({ category }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
