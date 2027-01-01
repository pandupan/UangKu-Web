import { createAuth } from "@/lib/auth";

function handleAuthRequest(request: Request): Promise<Response> {
  return createAuth(new URL(request.url).origin).handler(request);
}

export const GET = handleAuthRequest;
export const POST = handleAuthRequest;
export const PUT = handleAuthRequest;
export const PATCH = handleAuthRequest;
export const DELETE = handleAuthRequest;
