import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, verifySessionToken } from "@/lib/auth";

function relativeRedirect(location: string): NextResponse {
  return new NextResponse(null, {
    status: 307,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
    },
  });
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const rawToken = request.cookies.get(COOKIE_NAME)?.value;
  const user = rawToken ? verifySessionToken(rawToken) : null;

  if (pathname === "/login") {
    if (user) {
      return relativeRedirect("/planning");
    }
    return NextResponse.next();
  }

  if (!user) {
    return relativeRedirect("/login");
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
