import handler from "vinext/server/fetch-handler";
import { toDateKey } from "../src/lib/dates";
import { shiftDateKey } from "../src/lib/period";
import { isRateLimited, rateLimitResponse } from "../src/lib/rate-limit";
import { sendScheduledRecaps } from "../src/lib/recap";
import { recordDueRecurringForAll } from "../src/lib/recurring";
import { withSecurityHeaders } from "../src/lib/security-headers";
import { SITE_URL } from "../src/lib/site";

const MONTHLY_RECAP_CRON = "0 1 1 * *";
const WINDOW_SECONDS = 60;
/** Percobaan yang bisa dipakai menebak sandi atau membanjiri email orang lain. */
const SENSITIVE_AUTH_PATH =
  /^\/api\/auth\/(?:sign-in|sign-up|request-password-reset|reset-password|send-verification-email)/u;

function pickRateLimiter(
  request: Request,
  env: Cloudflare.Env
): RateLimit | undefined {
  const { pathname } = new URL(request.url);
  if (request.method === "POST" && SENSITIVE_AUTH_PATH.test(pathname)) {
    return env.AUTH_RATE_LIMITER;
  }
  const isLimited =
    pathname.startsWith("/api/") &&
    pathname !== "/api/health" &&
    pathname !== "/api/auth/get-session";
  return isLimited ? env.API_RATE_LIMITER : undefined;
}

export default {
  ...handler,
  async fetch(
    request: Request,
    env: Cloudflare.Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    const response = (await isRateLimited(
      request,
      pickRateLimiter(request, env)
    ))
      ? rateLimitResponse(WINDOW_SECONDS)
      : await handler.fetch(request, env, ctx);
    return withSecurityHeaders(response);
  },
  async scheduled(
    { cron }: ScheduledController,
    env: Cloudflare.Env
  ): Promise<void> {
    await recordDueRecurringForAll(env.DB);
    const isMonthly = cron === MONTHLY_RECAP_CRON;
    const today = toDateKey();
    const counts = await sendScheduledRecaps({
      db: env.DB,
      runtimeEnv: env,
      appOrigin: SITE_URL,
      period: isMonthly ? "monthly" : "weekly",
      // Rekap bulanan berjalan tanggal 1, jadi yang direkap adalah bulan kemarin.
      today: isMonthly ? shiftDateKey(today, -1) : today,
    });
    console.info("Rekap terkirim:", counts);
  },
};
