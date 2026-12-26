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
    });

    return Response.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
