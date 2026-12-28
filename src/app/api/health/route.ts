import { env } from "cloudflare:workers";
import { withTimingJson } from "@/lib/api-helpers";
import { getSessionFromRequest } from "@/lib/auth";
import { ServerTiming } from "@/lib/perf";

export async function GET(request: Request): Promise<Response> {
  const timing = new ServerTiming();
  const stopTotal = timing.start("total");

  try {
    const [row, session] = await timing.measure("db", () =>
      Promise.all([
        env.DB.prepare('SELECT COUNT(*) AS count FROM "user"').first<{
          count: number;
        }>(),
        getSessionFromRequest(request).catch(() => null),
      ])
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
        ...(session?.user ? { userCount: Number(row?.count ?? 0) } : {}),
      },
      timing
    );
  } catch {
    stopTotal();
    return timing.apply(
      Response.json(
        { status: "error", message: "Layanan sementara tidak tersedia." },
        { status: 500, headers: { "Cache-Control": "private, no-store" } }
      )
    );
  }
}
