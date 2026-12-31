import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { safeNextPath, withNext } from "@/lib/site";

const SESSION_COOKIE = "better-auth.session_token=";

/**
 * Mengarahkan sebelum halaman dikirim, jadi tidak ada halaman yang berkedip:
 * yang sudah masuk tidak melihat formulir masuk, yang belum masuk tidak melihat
 * kerangka aplikasi kosong dan tetap sampai ke tujuannya setelah masuk.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const hasCookie = request.headers.get("cookie")?.includes(SESSION_COOKIE);

  if (pathname === "/login" || pathname === "/register") {
    // Cookie saja belum cukup: bila sesinya habis, dua halaman akan saling melempar.
    const session = hasCookie
      ? await getSessionFromRequest(request).catch(() => null)
      : null;
    return session
      ? redirectTo(request, safeNextPath(searchParams.get("next")))
      : NextResponse.next();
  }
  // Permintaan saat build tidak bertanda "document", jadi halamannya tetap ikut dirender.
  const opened = request.headers.get("sec-fetch-dest") === "document";
  return opened && !hasCookie
    ? redirectTo(request, withNext("/login", pathname + search))
    : NextResponse.next();
}

function redirectTo(request: NextRequest, path: string) {
  return NextResponse.redirect(new URL(path, request.url));
}

export const config = {
  matcher: [
    "/login",
    "/register",
    "/mulai",
    "/dashboard/:path*",
    "/summary/:path*",
    "/budgets/:path*",
    "/transactions/:path*",
    "/recurring/:path*",
    "/wallets/:path*",
    "/categories/:path*",
    "/friends/:path*",
    "/couple/:path*",
    "/settings/:path*",
  ],
};
