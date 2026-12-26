import { env } from "cloudflare:workers";
import { createAuth } from "@/lib/auth";

function handleAuthRequest(request: Request): Promise<Response> {
  const requestOrigin = new URL(request.url).origin;
  const auth = createAuth(env.DB, env, requestOrigin);
  return auth.handler(request);
}

export const GET = handleAuthRequest;
export const POST = handleAuthRequest;
export const PUT = handleAuthRequest;
export const PATCH = handleAuthRequest;
export const DELETE = handleAuthRequest;
