import handler from "vinext/server/fetch-handler";
import { dispatchScheduledRecaps } from "../src/lib/api-helpers";
import { createPrismaClient } from "../src/lib/prisma";
import {
  applySecurityHeaders,
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "../src/lib/rate-limit";
import { materializeDueRecurringTransactions } from "../src/lib/recurring";

const MONTHLY_RECAP_CRON = "0 1 1 * *";
const FALLBACK_APP_ORIGIN = "https://uangku-web.workers.dev";

export default {
  ...handler,
  async fetch(
    request: Request,
    env: Cloudflare.Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const shouldEdgeLimit =
      Boolean(env.API_RATE_LIMITER) &&
      pathname.startsWith("/api/") &&
      pathname !== "/api/health" &&
      pathname !== "/api/auth/get-session";

    if (shouldEdgeLimit) {
      const rate = await checkRateLimit({
        key: `edge:${getClientIp(request)}`,
        limit: 120,
        windowMs: 60_000,
        binding: env.API_RATE_LIMITER,
      });
      if (!rate.allowed) {
        return applySecurityHeaders(
          rateLimitResponse(
            rate.retryAfterSec,
            "Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi ya."
          )
        );
      }
    }

    const response = await handler.fetch(request, env, ctx);
    return applySecurityHeaders(response);
  },
  async scheduled(
    controller: ScheduledController,
    env: Cloudflare.Env
  ): Promise<void> {
    const period =
      controller.cron === MONTHLY_RECAP_CRON ? "monthly" : "weekly";
    const prisma = createPrismaClient(env.DB);
    const appOrigin = env.BETTER_AUTH_URL?.trim() || FALLBACK_APP_ORIGIN;

    await materializeDueRecurringTransactions({
      db: env.DB,
      prisma,
    });

    await dispatchScheduledRecaps({
      prisma,
      runtimeEnv: env,
      period,
      appOrigin,
    });
  },
};
