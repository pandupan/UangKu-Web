import { env } from "cloudflare:workers";
import {
  computeAndSendUserRecap,
  handleApiError,
  readJsonBody,
  requireSession,
} from "@/lib/api-helpers";
import { sendRecapSchema } from "@/lib/api-types";
import { createPrismaClient } from "@/lib/prisma";

export async function POST(request: Request): Promise<Response> {
  try {
    const { user } = await requireSession(request);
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

    return Response.json({
      sent: result.sent,
      skipped: Boolean(result.skipped),
      ...(result.code ? { code: result.code } : {}),
      provider: result.provider,
      preview: result.preview,
      ...(result.error ? { error: result.error } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
