import { env } from "cloudflare:workers";
import { errorResponse, json } from "@/lib/http";

export async function GET(): Promise<Response> {
  try {
    await env.DB.prepare("SELECT 1").first();
    return json({
      status: "ok",
      runtime: "vinext-cloudflare-workers",
      bindings: {
        db: true,
        ai: Boolean(env.AI),
        storage: Boolean(env.STORAGE),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
