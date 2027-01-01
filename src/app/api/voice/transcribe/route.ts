import { env } from "cloudflare:workers";
import { ApiError } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";
import {
  STT_UNAVAILABLE_CODE,
  STT_UNAVAILABLE_MESSAGE,
  transcribeAudioWithWorkersAI,
  VoicePipelineError,
  validateAudioUpload,
} from "@/lib/voice";
import { withVoiceErrors } from "@/lib/voice-context";

async function readAudioForm(request: Request): Promise<Blob> {
  const form = await request.formData().catch((error: unknown) => {
    throw new ApiError(400, "Rekaman suara wajib dilampirkan.", undefined, {
      cause: error,
    });
  });
  const audio = form.get("audio");
  if (!(audio instanceof Blob)) {
    throw new ApiError(400, "Rekaman suara wajib dilampirkan.");
  }
  validateAudioUpload({
    contentType: audio.type,
    fileName: audio instanceof File ? audio.name : undefined,
    size: audio.size,
  });
  return audio;
}

/**
 * Mengubah rekaman menjadi tulisan. Rekaman hanya diolah di memori dan tidak
 * pernah disimpan (ADR 0001).
 */
export const POST = userRoute(({ request, timing, user }) => {
  limitPerMinute(
    "voice-transcribe",
    user.id,
    20,
    "Terlalu banyak rekaman suara dalam satu menit. Tunggu sebentar ya."
  );
  return withVoiceErrors(async () => {
    const audio = await readAudioForm(request);
    if (!env.AI) {
      throw new VoicePipelineError(STT_UNAVAILABLE_MESSAGE, {
        code: STT_UNAVAILABLE_CODE,
        status: 503,
      });
    }
    const { AI: ai } = env;
    const bytes = new Uint8Array(await audio.arrayBuffer());
    return timing.measure("stt", () =>
      transcribeAudioWithWorkersAI({ ai, bytes, language: "id" })
    );
  });
});
