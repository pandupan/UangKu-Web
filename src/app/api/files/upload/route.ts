import { env } from "cloudflare:workers";
import { ApiError, json } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { MAX_IMAGE_BYTES, storeImage } from "@/lib/storage";
import { normalizeUploadFolder } from "@/lib/storage-keys";
import { userRoute } from "@/lib/user-route";

const FORM_OVERHEAD_BYTES = 10 * 1024;

export const POST = userRoute(async ({ request, user }) => {
  limitPerMinute(
    "files:upload",
    user.id,
    20,
    "Batas unggah foto tercapai. Tunggu sebentar sebelum unggah lagi ya."
  );
  // Ditolak sebelum isinya dibaca ke memori.
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_IMAGE_BYTES + FORM_OVERHEAD_BYTES) {
    throw new ApiError(400, "Ukuran gambar melebihi batas maksimal 5 MB.");
  }

  const form = await request.formData().catch((error: unknown) => {
    throw new ApiError(400, "File gambar wajib dilampirkan.", undefined, {
      cause: error,
    });
  });
  const file = form.get("file");
  if (!(file instanceof Blob)) {
    throw new ApiError(400, "File gambar wajib dilampirkan.");
  }
  const folder = normalizeUploadFolder(form.get("folder"));
  return json(await storeImage(env, user.id, folder, file), 201);
});
