import handler from "vinext/server/fetch-handler";
import { dispatchScheduledRecaps } from "../src/lib/api-helpers";
import { createPrismaClient } from "../src/lib/prisma";

const MONTHLY_RECAP_CRON = "0 1 1 * *";
const FALLBACK_APP_ORIGIN = "https://uangku-web.workers.dev";

export default {
  ...handler,
  fetch(
    request: Request,
    env: Cloudflare.Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    return handler.fetch(request, env, ctx);
  },
  async scheduled(
    controller: ScheduledController,
    env: Cloudflare.Env
  ): Promise<void> {
    const period =
      controller.cron === MONTHLY_RECAP_CRON ? "monthly" : "weekly";
    const prisma = createPrismaClient(env.DB);
    const appOrigin = env.BETTER_AUTH_URL?.trim() || FALLBACK_APP_ORIGIN;

    await dispatchScheduledRecaps({
      prisma,
      runtimeEnv: env,
      period,
      appOrigin,
    });
  },
};
