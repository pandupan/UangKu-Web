import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  normalizeUploadFolder,
  requireSession,
} from "@/lib/api-helpers";
import { createPrismaClient } from "@/lib/prisma";
import { uploadImageAttachment } from "@/lib/storage";

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const formData = await request.formData();
    const rawFile = formData.get("file");
    const rawFolder = formData.get("folder");

    if (!(rawFile instanceof Blob)) {
      throw new ApiError(400, "File gambar wajib dilampirkan.");
    }

    const folder = normalizeUploadFolder(
      typeof rawFolder === "string" ? rawFolder : null
    );
    const contentType = rawFile.type || "application/octet-stream";
    const buffer = await rawFile.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    const prisma = createPrismaClient(env.DB);
    const uploaded = await uploadImageAttachment({
      bytes,
      contentType,
      db: prisma,
      folder,
      storage: env.STORAGE,
      userId: user.id,
    });

    return Response.json(uploaded, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
