import { input, blockedInput } from "@/lib/inventory-assistant/request";
import { blockedReply } from "@/lib/inventory-assistant/sensitive";
import type { NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function proxy(request: NextRequest) {
  const start = performance.now();
  // 固定回覆不含任何庫藏資訊。其餘請求仍須經過完整登入與權限檢查。
  if (
    request.method === "POST" &&
    request.nextUrl.pathname === "/api/assistant"
  ) {
    const parsed = input.safeParse(
      await request
        .clone()
        .json()
        .catch(() => null),
    );
    if (blockedInput(parsed))
      return Response.json(
        { success: true, data: blockedReply() },
        {
          headers: { "Cache-Control": "private, no-store" },
        },
      );
  }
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
