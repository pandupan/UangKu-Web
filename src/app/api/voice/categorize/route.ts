import { env } from "cloudflare:workers";
import { z } from "zod";
import { readJsonBody } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { userRoute } from "@/lib/user-route";
import { categorizeTranscript, MAX_TRANSCRIPT_LENGTH } from "@/lib/voice";
import { getVoiceContext, withVoiceErrors } from "@/lib/voice-context";

const bodySchema = z.object({
  transcript: z
    .string("Transkrip catatan suara tidak boleh kosong.")
    .trim()
    .min(1, "Transkrip catatan suara tidak boleh kosong.")
    .max(
      MAX_TRANSCRIPT_LENGTH,
      `Transkrip maksimal ${MAX_TRANSCRIPT_LENGTH} karakter.`
    ),
  clientDate: z.string().trim().max(32).optional(),
});

/** Mengubah ucapan menjadi draf catatan. Draf tidak langsung disimpan. */
export const POST = userRoute(async ({ db, request, timing, user }) => {
  limitPerMinute(
    "voice-categorize",
    user.id,
    25,
    "Terlalu banyak permintaan catat suara dalam satu menit. Tunggu sebentar ya."
  );
  const { clientDate, transcript } = bodySchema.parse(
    await readJsonBody(request)
  );
  const context = await timing.measure("db", () =>
    getVoiceContext(db, user.id)
  );
  return timing.measure("ai", () =>
    withVoiceErrors(() =>
      categorizeTranscript({
        apiKey: env.GOOGLE_AI_STUDIO_API_KEY,
        context: { ...context, clientDate },
        transcript,
      })
    )
  );
});
