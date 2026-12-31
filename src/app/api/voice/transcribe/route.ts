import { env } from "cloudflare:workers";
import { getSessionFromRequest } from "@/lib/auth";
import { withPrivateNoStore } from "@/lib/http";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  STT_UNAVAILABLE_CODE,
  STT_UNAVAILABLE_MESSAGE,
  transcribeAudioWithWorkersAI,
  VoicePipelineError,
  validateAudioUpload,
} from "@/lib/voice";

const VOICE_TRANSCRIBE_LIMIT = 20;
const VOICE_TRANSCRIBE_WINDOW_MS = 60_000;

/**
 * Stage 1: Ephemeral Speech-to-Text via Cloudflare Workers AI Whisper.
 *
 * Per ADR 0001:
 * - Audio bytes are processed strictly in memory and discarded immediately.
 * - Never writes audio blobs to Cloudflare R2 or D1.
 */
export async function POST(request: Request): Promise<Response> {
  const session = await getSessionFromRequest(request);
  if (!session?.user) {
    return withPrivateNoStore(
      Response.json(
        { error: "Sesi tidak ditemukan. Silakan masuk terlebih dahulu." },
        { status: 401 }
      )
    );
  }

  const rate = await checkRateLimit({
    key: `voice:transcribe:${session.user.id}`,
    limit: VOICE_TRANSCRIBE_LIMIT,
    windowMs: VOICE_TRANSCRIBE_WINDOW_MS,
  });
  if (!rate.allowed) {
    return rateLimitResponse(
      rate.retryAfterSec,
      "Terlalu banyak rekaman suara dalam satu menit. Tunggu sebentar ya."
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return withPrivateNoStore(
      Response.json(
        {
          error:
            "Permintaan tidak valid. Kirim berkas audio menggunakan multipart/form-data dengan field 'audio'.",
        },
        { status: 400 }
      )
    );
  }

  const audioEntry = formData.get("audio");
  if (!(audioEntry instanceof Blob)) {
    return withPrivateNoStore(
      Response.json(
        { error: "Field 'audio' wajib berisi berkas rekaman suara." },
        { status: 400 }
      )
    );
  }

  const fileName =
    "name" in audioEntry && typeof audioEntry.name === "string"
      ? audioEntry.name
      : undefined;

  try {
    validateAudioUpload({
      contentType: audioEntry.type,
      fileName,
      size: audioEntry.size,
    });
  } catch (error) {
    if (error instanceof VoicePipelineError) {
      return withPrivateNoStore(
        Response.json(
          { error: error.message, code: error.code },
          { status: error.status }
        )
      );
    }
    return withPrivateNoStore(
      Response.json({ error: "Berkas audio tidak valid." }, { status: 400 })
    );
  }

  if (!env.AI) {
    return withPrivateNoStore(
      Response.json(
        {
          error: STT_UNAVAILABLE_MESSAGE,
          code: STT_UNAVAILABLE_CODE,
        },
        { status: 503 }
      )
    );
  }

  try {
    const audioBuffer = await audioEntry.arrayBuffer();
    const audioBytes = new Uint8Array(audioBuffer);
    const result = await transcribeAudioWithWorkersAI({
      ai: env.AI,
      bytes: audioBytes,
      language: "id",
    });

    return withPrivateNoStore(Response.json(result, { status: 200 }));
  } catch (error) {
    if (error instanceof VoicePipelineError) {
      return withPrivateNoStore(
        Response.json(
          {
            error: error.message,
            code: error.code,
          },
          { status: error.status }
        )
      );
    }

    return withPrivateNoStore(
      Response.json(
        {
          error: STT_UNAVAILABLE_MESSAGE,
          code: STT_UNAVAILABLE_CODE,
        },
        { status: 503 }
      )
    );
  }
}
