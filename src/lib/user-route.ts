import { env } from "cloudflare:workers";
import { getSessionFromRequest } from "./auth";
import { ApiError, errorResponse, json } from "./http";
import { ServerTiming } from "./server-timing";

export interface UserRequest<Params> {
  db: D1Database;
  params: Params;
  request: Request;
  searchParams: URLSearchParams;
  timing: ServerTiming;
  user: { email: string; id: string; name: string };
}

/**
 * Membungkus route yang butuh login: memeriksa sesi, mengubah kesalahan menjadi
 * jawaban JSON, dan memasang `Server-Timing`. Handler boleh mengembalikan data
 * biasa (menjadi JSON 200) atau `Response`.
 */
export function userRoute<Params = Record<string, never>>(
  handler: (context: UserRequest<Params>) => Promise<object>
) {
  return async (
    request: Request,
    route: { params: Promise<Params> }
  ): Promise<Response> => {
    const timing = new ServerTiming();
    try {
      const session = await timing.measure("auth", () =>
        getSessionFromRequest(request)
      );
      if (!session?.user) {
        throw new ApiError(
          401,
          "Silakan login terlebih dahulu.",
          "UNAUTHORIZED"
        );
      }
      const result = await handler({
        db: env.DB,
        params: await route.params,
        request,
        searchParams: new URL(request.url).searchParams,
        timing,
        user: session.user,
      });
      return timing.apply(result instanceof Response ? result : json(result));
    } catch (error) {
      return timing.apply(errorResponse(error));
    }
  };
}
