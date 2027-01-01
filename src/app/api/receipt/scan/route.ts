import { env } from "cloudflare:workers";
import { ApiError } from "@/lib/http";
import { detectImageType } from "@/lib/image-type";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";
import {
  scanReceiptImageWithGemini,
  validateReceiptImageUpload,
} from "@/lib/voice";
import { getVoiceContext, withVoiceErrors } from "@/lib/voice-context";

async function readReceiptForm(request: Request) {
  const form = await request.formData().catch((error: unknown) => {
    throw new ApiError(400, "Foto struk wajib dilampirkan.", undefined, {
      cause: error,
    });
  });
  const image = form.get("image");
  if (!(image instanceof Blob)) {
    throw new ApiError(400, "Foto struk wajib dilampirkan.");
  }
  validateReceiptImageUpload({
    contentType: image.type,
    fileName: image instanceof File ? image.name : undefined,
    size: image.size,
  });
  const bytes = new Uint8Array(await image.arrayBuffer());
  const mimeType = detectImageType(bytes);
  if (!mimeType || mimeType === "image/gif") {
    throw new ApiError(
      400,
      "Isi foto struk bukan gambar yang valid. Gunakan JPG, PNG, WebP, atau HEIC.",
      "INVALID_RECEIPT_MAGIC_BYTES"
    );
  }
  const clientDate = form.get("clientDate");
  return {
    bytes,
    mimeType,
    clientDate:
      typeof clientDate === "string"
        ? clientDate.trim().slice(0, 32) || undefined
        : undefined,
  };
}

/** Membaca foto struk menjadi draf transaksi. Foto tidak disimpan dan draf tidak langsung dicatat. */
export const POST = userRoute(({ db, request, timing, user }) => {
  limitPerMinute(
    "receipt-scan",
    user.id,
    15,
    "Terlalu banyak pemindaian struk dalam satu menit. Tunggu sebentar ya."
  );
  return withVoiceErrors(async () => {
    const { bytes, clientDate, mimeType } = await readReceiptForm(request);
    const context = await timing.measure("db", () =>
      getVoiceContext(db, user.id)
    );
    return timing.measure("ai", () =>
      scanReceiptImageWithGemini({
        apiKey: env.GOOGLE_AI_STUDIO_API_KEY,
        bytes,
        context: { ...context, clientDate },
        mimeType,
      })
    );
  });
});
