import type { NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function proxy(request: NextRequest) {
  const start = performance.now();
  const response = await updateSession(request);
  if (request.nextUrl.pathname.startsWith("/api/")) {
    // Keep proxy time separate from the route's Server-Timing header.
    response.headers.set(
      "X-Proxy-Duration-Ms",
      (performance.now() - start).toFixed(1),
    );
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};
