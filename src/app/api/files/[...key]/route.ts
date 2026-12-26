import { env } from "cloudflare:workers";
import { createPrismaClient } from "@/lib/prisma";
import { getImageAttachment } from "@/lib/storage";

interface RouteContext {
  params: Promise<{ key: string[] }>;
}

export async function GET(
  _request: Request,
  context: RouteContext
): Promise<Response> {
  const { key: segments } = await context.params;
  const key = segments.map((segment) => decodeURIComponent(segment)).join("/");

  if (!key || key.includes("..")) {
    return Response.json({ error: "Kunci file tidak valid." }, { status: 400 });
  }

  const prisma = createPrismaClient(env.DB);
  const file = await getImageAttachment({
    db: prisma,
    storage: env.STORAGE,
    key,
  });

  if (!file) {
    return Response.json({ error: "File tidak ditemukan." }, { status: 404 });
  }

  const body = new Blob([new Uint8Array(file.bytes)], {
    type: file.contentType,
  });

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Storage-Backend": file.backend,
    },
  });
}
