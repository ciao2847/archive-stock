import "server-only";
import type { serverTiming } from "./server-timing";

import { createClient } from "@/utils/supabase/server";

export type UserRole = "admin" | "staff";

type AuthenticatedApiContext = {
  ok: true;
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  userName: string;
  inventoryOwnerId: string;
  role: UserRole;
};

type RejectedApiContext = {
  ok: false;
  response: Response;
};

export async function requireApiUser(
  allowedRoles: readonly UserRole[] = ["admin", "staff"],
  timing?: ReturnType<typeof serverTiming>,
): Promise<AuthenticatedApiContext | RejectedApiContext> {
  function measure<T>(name: string, task: PromiseLike<T>) {
    return timing ? timing.measure(name, task) : task;
  }
  const supabase = await measure("auth.client", createClient());
  const {
    data: { user },
    error: userError,
  } = await measure("auth.user", supabase.auth.getUser());

  if (userError || !user) {
    return {
      ok: false,
      response: apiFailure("請先登入", 401),
    };
  }

  // 角色、綁定庫藏與名稱在同一列：一次查完（每個 API 都經過這裡）。
  // my_role() 讀的也是這一列；'disabled' 或任何未知角色都不放行。
  const { data: profile, error: profileError } = await measure(
    "auth.profile",
    supabase
      .from("profiles")
      .select("role,inventory_owner_id,display_name")
      .eq("id", user.id)
      .maybeSingle(),
  );
  const role =
    profile?.role === "admin" || profile?.role === "staff"
      ? profile.role
      : null;
  if (profileError || !role || !allowedRoles.includes(role)) {
    return {
      ok: false,
      response: apiFailure("權限不足", 403),
    };
  }

  if (!profile?.inventory_owner_id) {
    return {
      ok: false,
      response: apiFailure("帳號尚未綁定庫藏", 403),
    };
  }

  return {
    ok: true,
    supabase,
    userId: user.id,
    userName:
      profile.display_name?.trim() || user.email?.split("@")[0] || "使用者",
    inventoryOwnerId: profile.inventory_owner_id,
    role,
  };
}

export function apiSuccess<T>(data: T, status = 200) {
  return Response.json(
    { success: true, data },
    {
      status,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    },
  );
}

export function apiFailure(error: string, status: number, code?: string) {
  return Response.json(
    { success: false, error, ...(code ? { code } : {}) },
    {
      status,
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    },
  );
}

/** Keep unexpected server failures in the same JSON contract as API errors. */
export async function withApiErrorHandling(
  operation: string,
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    const requestId = crypto.randomUUID();
    console.error("API request failed", { operation, requestId, error });
    return apiFailure(
      `伺服器處理失敗（追蹤碼：${requestId}）。請先重新整理確認是否已儲存，再重試`,
      500,
      "INTERNAL_ERROR",
    );
  }
}
