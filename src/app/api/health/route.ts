import { env } from "cloudflare:workers";
import { createPrismaClient } from "@/lib/prisma";

export async function GET(): Promise<Response> {
  try {
    const prisma = createPrismaClient(env.DB);
    const userCount = await prisma.user.count();

    return Response.json({
      status: "ok",
      runtime: "vinext-cloudflare-workers",
      bindings: {
        db: true,
        ai: Boolean(env.AI),
        storage: Boolean(env.STORAGE),
      },
      userCount,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return Response.json({ status: "error", message }, { status: 500 });
  }
}
