import { env } from "cloudflare:workers";
import {
  computeAndSendUserRecap,
  handleApiError,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { sendRecapSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";
import {
  checkRateLimit,
  rateLimitResponse,
  withPrivateNoStore,
} from "@/lib/rate-limit";

const SEND_RECAP_LIMIT = 5;
const SEND_RECAP_WINDOW_MS = 60_000;

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
    const rate = await checkRateLimit({
      key: `reports:send-recap:${user.id}`,
      limit: SEND_RECAP_LIMIT,
      windowMs: SEND_RECAP_WINDOW_MS,
    });
    if (!rate.allowed) {
      return rateLimitResponse(
        rate.retryAfterSec,
        "Batas kirim email rekap tercapai. Coba lagi dalam sebentar ya."
      );
    }

    const body = await readJsonBody(request);
    const parsed = sendRecapSchema.parse(body);

    const prisma = createPrismaClient(env.DB);
    const appOrigin = new URL(request.url).origin;
    const result = await computeAndSendUserRecap({
      prisma,
      runtimeEnv: env,
      userId: user.id,
      period: parsed.period,
      appOrigin,
      skipIfEmpty: false,
    });

    return withPrivateNoStore(
      Response.json({
        sent: result.sent,
        skipped: Boolean(result.skipped),
        ...(result.code ? { code: result.code } : {}),
        provider: result.provider,
        preview: result.preview,
        ...(result.error ? { error: result.error } : {}),
      })
    );
  } catch (error) {
    return withPrivateNoStore(handleApiError(error));
  }
}
