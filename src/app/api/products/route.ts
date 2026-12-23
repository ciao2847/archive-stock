import { serverTiming } from "@/lib/api/server-timing";
import {
  productStatusWithReservations,
  readProductReservations,
} from "@/lib/product-reservations";
import { productCostFailure } from "@/lib/api/product-costs-server";
import { readActiveProducts } from "@/lib/api/active-products";
import { z } from "zod";
import {
  apiFailure,
  apiSuccess,
  requireApiUser,
  withApiErrorHandling,
} from "@/lib/api/server-auth";
import { createProductSchema } from "@/lib/validation/products";
import { PRODUCT_STATUS_LABELS, toNumber } from "@/constants";
import { getSignedImageUrls } from "@/lib/product-images";
import type { Product } from "@/lib/types";

type ProductRow = {
  id: string;
  owner_id: string;
  sku: string;
  name: string;
  preorder_item_name: string | null;
  category: string;
  country: string | null;
  source: string | null;
  stock: number;
  status: string;
  price: number | string | null;
  image_paths: string[] | null;
  poster_format: string | null;
  poster_size: string | null;
  poster_crafts: string[] | null;
  description: string | null;
  identifying_features: string | null;
  owner:
    | { display_name: string | null }
    | { display_name: string | null }[]
    | null;
  product_qr_labels?: { count: number }[];
  location_movements?: { count: number }[];
  works: { title_zh: string | null } | { title_zh: string | null }[] | null;
  locations: { code: string | null } | { code: string | null }[] | null;
};

const firstRelation = <T>(relation: T | T[] | null): T | null =>
  Array.isArray(relation) ? (relation[0] ?? null) : relation;

export async function GET() {
  const timing = serverTiming();
  const auth = await timing.measure("auth", requireApiUser(undefined, timing));
  if (!auth.ok) return timing.finish(auth.response);

  const db = auth.supabase as import("@supabase/supabase-js").SupabaseClient;
  // Reservations, fan-made tags and storage allocations do not depend on the
  // product rows: start them with the product query. Only image URLs wait.
  const others = Promise.all([
    timing.measure(
      "reservations",
      readProductReservations(db).catch(() => null),
    ),
    timing.measure("fanmade", db.from("fanmade_details").select("product_id")),
    timing.measure(
      "locations",
      db
        .from("product_location_stocks")
        .select(
          "product_id,quantity,locations!product_location_stocks_location_id_fkey(code,display_name)",
        ),
    ),
  ]);
  // The allocation table adds another path to locations; select the primary-location FK explicitly.
  const { data, error } = await timing.measure(
    "products",
    readActiveProducts((filterMerged) => {
      const query = auth.supabase
        .from("products")
        .select(
          "id,owner_id,sku,name,preorder_item_name,category,country,source,stock,status,price,image_paths,poster_format,poster_size,poster_crafts,identifying_features,description,product_qr_labels(count),location_movements(count),works(title_zh),locations!products_location_id_fkey(code),owner:profiles!products_owner_id_fkey(display_name)",
        );
      return (
        filterMerged ? query.is("merged_into_product_id", null) : query
      ).order("created_at", { ascending: false });
    }),
  );
  if (error) return apiFailure(error.message, 400, error.code);

  const rows = (data ?? []) as unknown as ProductRow[];
  const imagePaths = rows.flatMap((row) => row.image_paths?.slice(0, 2) ?? []);
  const [signedUrls, [reservations, fanmadeResult, allocationResult]] =
    await Promise.all([
      timing.measure(
        "images",
        getSignedImageUrls(auth.supabase, imagePaths).catch((error) => {
          // Products still load without images; keep the cause visible.
          console.error("GET /api/products: signing images failed", error);
          return new Map<string, string>();
        }),
      ),
      others,
    ]);
  if (!reservations)
    return apiFailure("商品預留數量讀取失敗，請重新載入。", 503);
  if (
    fanmadeResult.error &&
    !["42P01", "PGRST205"].includes(fanmadeResult.error.code)
  )
    return apiFailure("飯製商品分類讀取失敗，請重新載入", 503);
  const fanmadeIds = new Set(
    (fanmadeResult.data ?? []).map(
      (item: { product_id: string }) => item.product_id,
    ),
  );
  if (
    allocationResult.error &&
    !["42P01", "PGRST205", "PGRST200"].includes(allocationResult.error.code)
  )
    return apiFailure("庫位分配資料讀取失敗，請重新載入", 503);
  // Older deployments can still read products before the storage migration is applied.
  const allocations = (allocationResult.data ?? []) as unknown as Array<{
    product_id: string;
    quantity: number;
    locations: { code: string; display_name: string | null } | null;
  }>;
  const byProduct = new Map<string, typeof allocations>();
  for (const row of allocations) {
    if (!row.locations) continue;
    const list = byProduct.get(row.product_id);
    if (list) list.push(row);
    else byProduct.set(row.product_id, [row]);
  }
  const products: Product[] = rows.map((row) => {
    const assigned = byProduct.get(row.id) ?? [];
    const primaryCode = firstRelation(row.locations)?.code ?? "";
    const imagePath = row.image_paths?.[0];
    const thumbnailPath = row.image_paths?.[1] || imagePath;
    const image = imagePath ? signedUrls.get(imagePath) : undefined;
    return {
      id: row.sku,
      inventoryKind: fanmadeIds.has(row.id) ? "fanmade" : "standard",
      dbId: row.id,
      name: row.name,
      ...(row.preorder_item_name === null ||
      row.preorder_item_name === undefined
        ? {}
        : { preorderItemName: row.preorder_item_name }),
      hasInventoryHistory:
        row.stock > 0 ||
        Boolean(primaryCode) ||
        (row.product_qr_labels?.[0]?.count ?? 0) > 0 ||
        (row.location_movements?.[0]?.count ?? 0) > 0,
      ownerId: row.owner_id,
      ownerName: firstRelation(row.owner)?.display_name || "未命名使用者",
      work: firstRelation(row.works)?.title_zh || "未指定作品",
      category: row.category,
      country: row.country || "—",
      source: row.source || "—",
      format: row.poster_format || undefined,
      size: row.poster_size || undefined,
      crafts: row.poster_crafts ?? undefined,
      location: assigned[0]?.locations?.code || primaryCode || "未指定",
      primaryLocationCode: primaryCode,
      locationLabel:
        assigned
          .map(
            (a) =>
              `${a.locations?.display_name || a.locations?.code}（${a.quantity} 張）`,
          )
          .join("、") || undefined,
      stock: row.stock,
      status:
        PRODUCT_STATUS_LABELS[
          productStatusWithReservations(
            row.status,
            row.stock,
            reservations.get(row.id) ?? 0,
          )
        ] || "在庫",
      price: toNumber(row.price),
      description: row.description || "",
      feature: row.identifying_features || undefined,
      accent: "#5A87B1",
      image,
      thumbnail: thumbnailPath ? signedUrls.get(thumbnailPath) || image : image,
    };
  });
  return timing.finish(apiSuccess(products));
}

export async function POST(request: Request) {
  return withApiErrorHandling("POST /api/products", async () => {
    const auth = await requireApiUser();
    if (!auth.ok) return auth.response;

    const body = await request.json().catch(() => null);
    const parsedOwner = z.string().uuid().safeParse(body?.ownerId);
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) return apiFailure("商品資料格式不正確", 400);
    if (!parsedOwner.success) return apiFailure("商品使用者格式不正確", 400);
    if (auth.role !== "admin" && parsedOwner.data !== auth.inventoryOwnerId) {
      return apiFailure("不可替其他使用者建立商品", 403);
    }

    const input = parsed.data;
    if (input.costBatches !== undefined) {
      const { data, error } = await auth.supabase.rpc(
        "save_inventory_product_batches",
        { p_owner_id: parsedOwner.data, p_input: input },
      );
      if (error) return productCostFailure(error);

      return apiSuccess({ productId: String(data) }, 201);
    }
    if (input.unitCost !== undefined) {
      const { data, error } = await auth.supabase.rpc(
        "save_inventory_product_with_cost",
        { p_owner_id: parsedOwner.data, p_input: input },
      );
      if (error) return productCostFailure(error);
      return apiSuccess({ productId: String(data) }, 201);
    }

    if (input.preorderItemName !== undefined) {
      const { data, error } = await auth.supabase.rpc(
        "save_named_inventory_product",
        {
          p_owner_id: parsedOwner.data,
          p_input: input,
        },
      );
      if (error) return apiFailure(error.message, 400, error.code);
      return apiSuccess({ productId: String(data) }, 201);
    }
    const { data, error } = await auth.supabase.rpc(
      "create_inventory_product",
      {
        p_name: input.name,
        p_work: null as unknown as string,
        p_category: input.category,
        p_country: input.country,
        p_source: input.source,
        p_location: input.location,
        p_stock: input.stock,
        p_price: input.price,
        p_cost: 0, // Product costs have been retired; costs belong to accounting periods.
        p_image_paths: input.imagePaths,
        p_poster_format: input.format,
        p_poster_size: input.size,
        p_poster_crafts: input.crafts,
        p_description: input.description,
        p_identifying_features: input.feature,
        p_owner_id: parsedOwner.data,
      },
    );
    if (error) return apiFailure(error.message, 400, error.code);
    return apiSuccess({ productId: String(data) }, 201);
  });
}
