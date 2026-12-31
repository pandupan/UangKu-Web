import { env } from "cloudflare:workers";
import { sendRecapSchema } from "@/lib/api-types";
import { readJsonBody } from "@/lib/http";
import { limitPerMinute } from "@/lib/rate-limit";
import { sendRecap } from "@/lib/recap";
import { userRoute } from "@/lib/user-route";

export const POST = userRoute(async ({ db, request, user }) => {
  limitPerMinute(
    "send-recap",
    user.id,
    5,
    "Batas kirim email rekap tercapai. Coba lagi dalam sebentar ya."
  );
  const { period } = sendRecapSchema.parse(await readJsonBody(request));
  const { code, error, ok, preview, provider, skipped } = await sendRecap({
    db,
    runtimeEnv: env,
    userId: user.id,
    period,
    appOrigin: new URL(request.url).origin,
  });
  return {
    sent: ok,
    skipped: Boolean(skipped),
    code,
    provider,
    preview,
    error,
  };
});
