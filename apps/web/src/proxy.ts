import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifySessionToken } from "@/lib/auth";

function redirectTo(request: NextRequest, pathname: string): NextResponse {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host");

  let target: URL;
  if (host) {
    const proto = forwardedProto || request.nextUrl.protocol.replace(":", "") || "http";
    target = new URL(pathname, `${proto}://${host}`);
  } else {
    target = new URL(pathname, request.url);
  }

  const res = NextResponse.redirect(target, 307);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const rawToken = request.cookies.get(COOKIE_NAME)?.value;
  const user = rawToken ? verifySessionToken(rawToken) : null;

  if (pathname === "/login") {
    if (user) {
      return redirectTo(request, "/planning");
    }
    return NextResponse.next();
  }

  if (!user) {
    return redirectTo(request, "/login");
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
