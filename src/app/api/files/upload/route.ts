import { env } from "cloudflare:workers";
import {
  ApiError,
  handleApiError,
  normalizeUploadFolder,
  requireSession,
} from "@/lib/api-helpers";
import { createPrismaClient } from "@/lib/prisma";
import {
  checkRateLimit,
  rateLimitResponse,
  verifyImageMagicBytes,
  withPrivateNoStore,
} from "@/lib/rate-limit";
import { MAX_R2_FILE_SIZE_BYTES, uploadImageAttachment } from "@/lib/storage";

const FILE_UPLOAD_LIMIT = 20;
const FILE_UPLOAD_WINDOW_MS = 60_000;

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const rate = await checkRateLimit({
      key: `files:upload:${user.id}`,
      limit: FILE_UPLOAD_LIMIT,
      windowMs: FILE_UPLOAD_WINDOW_MS,
    });
    if (!rate.allowed) {
      return rateLimitResponse(
        rate.retryAfterSec,
        "Batas unggah foto tercapai. Tunggu sebentar sebelum unggah lagi ya."
      );
    }

    const formData = await request.formData();
    const rawFile = formData.get("file");
    const rawFolder = formData.get("folder");

    if (!(rawFile instanceof Blob)) {
      throw new ApiError(400, "File gambar wajib dilampirkan.");
    }

    if (rawFile.size <= 0) {
      throw new ApiError(400, "File gambar kosong.");
    }

    if (rawFile.size > MAX_R2_FILE_SIZE_BYTES) {
      const maxMb =
        Math.round((MAX_R2_FILE_SIZE_BYTES / (1024 * 1024)) * 10) / 10;
      throw new ApiError(
        400,
        `Ukuran gambar melebihi batas maksimal ${maxMb} MB.`
      );
    }

    const folder = normalizeUploadFolder(
      typeof rawFolder === "string" ? rawFolder : null
    );
    const claimedContentType = rawFile.type || "application/octet-stream";
    const buffer = await rawFile.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    const magicCheck = verifyImageMagicBytes(bytes, claimedContentType);
    if (!(magicCheck.valid && magicCheck.detectedMime)) {
      throw new ApiError(
        400,
        "Isi file bukan gambar yang valid. Gunakan JPG, PNG, WebP, GIF, atau HEIC.",
        "INVALID_IMAGE_FILE"
      );
    }

    const prisma = createPrismaClient(env.DB);
    const uploaded = await uploadImageAttachment({
      bytes,
      contentType: magicCheck.detectedMime,
      db: prisma,
      folder,
      storage: env.STORAGE,
      userId: user.id,
    });

    return withPrivateNoStore(Response.json(uploaded, { status: 201 }));
  } catch (error) {
    return withPrivateNoStore(handleApiError(error));
  }
}
