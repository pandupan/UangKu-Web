import { env } from "cloudflare:workers";
import { withTimingJson } from "@/lib/api-helpers";
import { ServerTiming } from "@/lib/perf";

export async function GET(): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const row = await timing.measure("db", () =>
      env.DB.prepare('SELECT COUNT(*) AS count FROM "user"').first<{
        count: number;
      }>()
    );

    stopTotal();
    return withTimingJson(
      {
        status: "ok",
        runtime: "vinext-cloudflare-workers",
        bindings: {
          db: true,
          ai: Boolean(env.AI),
          storage: Boolean(env.STORAGE),
        },
        userCount: Number(row?.count ?? 0),
      },
      timing
    );
  } catch (error) {
    stopTotal();
    const message = error instanceof Error ? error.message : "Unknown error";
    return timing.apply(
      Response.json({ status: "error", message }, { status: 500 })
    );
  }
}
