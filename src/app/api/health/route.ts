import { env } from "cloudflare:workers";
import { errorResponse, json } from "@/lib/http";
import { ServerTiming } from "@/lib/server-timing";

export async function GET(): Promise<Response> {
  const timing = new ServerTiming();
  try {
    await timing.measure("db", () => env.DB.prepare("SELECT 1").first());
    return timing.apply(
      json({
        status: "ok",
        runtime: "vinext-cloudflare-workers",
        bindings: {
          db: true,
          ai: Boolean(env.AI),
          storage: Boolean(env.STORAGE),
        },
      })
    );
  } catch (error) {
    return timing.apply(errorResponse(error));
  }
}
