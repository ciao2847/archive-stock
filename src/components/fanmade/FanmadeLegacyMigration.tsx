import { useState, type ReactNode } from "react";
import type { Product } from "@/lib/types";
import type { FanmadeManagement, FanmadeProduct } from "@/lib/fanmade/types";
import { InventoryProductPicker } from "@/components/order-management/InventoryProductPicker";

type Props = {
  catalog: FanmadeProduct[];
  renderProduct: (product: FanmadeProduct) => ReactNode;
  onSearch: (query: string) => void;
  onPublish?: (ids: string[]) => void;
  products: FanmadeManagement["legacy"];
  inventory: Product[];
  busy: boolean;
  price: number | null;
  onMigrate: (productId: string, craft: string) => void;
};

export function FanmadeLegacyMigration({
  products,
  catalog,
  renderProduct,
  onSearch,
  onPublish,
  inventory,
  busy,
  price,
  onMigrate,
}: Props) {
  const [selected, setSelected] = useState(new Set<string>());
  const [crafts, setCrafts] = useState<Record<string, string>>({});
  const byId = new Map(inventory.map((p) => [p.dbId, p]));
  const items = products.map((p) => {
    const source = byId.get(p.id);
    return {
      dbId: p.id,
      id: source?.id ?? "",
      name: p.name,
      category: source?.category || "海報",
      work: source?.work || "飯製",
      source: [source?.source, ...(p.crafts ?? [])].join(" "),
      price: source?.price,
      stock: p.stock,
      thumbnail: source?.thumbnail || source?.image,
    };
  });
  // Products already on this form are managed in the order list above.
  const current = catalog
    .filter((product) => !product.listed)
    .map((product) => ({
      dbId: product.id,
      id: product.sku,
      name: product.title,
      category: "海報",
      work: product.ip,
      source: product.craft,
      stock: product.stock,
      product,
    }));
  const combined = [...current, ...items];
  const pending = products.filter((p) => selected.has(p.id));
  return (
    <div className="mb-4 min-w-0">
      <InventoryProductPicker
        title="帶入既有商品資料"
        legacy
        products={combined}
        renderItem={(item) =>
          "product" in item
            ? renderProduct(item.product as FanmadeProduct)
            : null
        }
        onSearch={onSearch}
        canAdd={(item) =>
          !("product" in item) ||
          Boolean(onPublish && (item.product as FanmadeProduct).active)
        }
        selectedIds={
          new Set([
            ...selected,
            ...catalog.filter((p) => p.listed).map((p) => p.id),
          ])
        }
        busy={busy}
        onToggle={(id) =>
          setSelected((current) => {
            const next = new Set(current);
            if (!next.delete(id)) next.add(id);
            return next;
          })
        }
        onAddAll={(matches) => {
          const ids = matches
            .filter(
              (item) =>
                "product" in item && !(item.product as FanmadeProduct).listed,
            )
            .map((item) => item.dbId);
          if (ids.length > 100) {
            window.alert("請縮小搜尋範圍，每次最多加入 100 項。");
            return;
          }
          setSelected(
            (current) =>
              new Set([
                ...current,
                ...matches
                  .filter((item) => !("product" in item))
                  .map((item) => item.dbId),
              ]),
          );
          if (ids.length) onPublish?.(ids);
        }}
      />
      {pending.length > 0 && (
        <section className="mt-3 space-y-3">
          <h3 className="text-[15px] font-bold">
            核對舊飯製資料後轉入（{pending.length}）
          </h3>
          <p className="text-[12px] leading-6 text-muted">
            每筆舊資料填寫一種工藝後轉入飯製，並從一般訂購表單移出，既有訂單保留。轉入後即可加入訂購及上傳實拍影片。
          </p>
          {price === null && (
            <p role="status" className="text-danger">
              請先儲存飯製統一售價，再轉入商品。
            </p>
          )}
          {pending.map((p) => {
            const craft =
              crafts[p.id] ?? (p.crafts?.length === 1 ? p.crafts[0] : "");
            return (
              <div
                key={p.id}
                className="grid items-center gap-3 rounded-[8px] border border-line p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
              >
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <b>{p.name}</b>
                  <div className="text-[12px] text-muted">
                    {p.crafts?.join("／") || "未設定工藝"}
                  </div>
                </div>
                <label className="min-w-0 text-[12px] font-bold">
                  轉入工藝
                  <input
                    className="mt-1 h-10 w-full min-w-0 rounded-[8px] border border-line px-3 text-base"
                    aria-label={p.name + "轉入工藝"}
                    disabled={busy}
                    value={craft}
                    list="fanmade-crafts"
                    maxLength={100}
                    placeholder="選擇或輸入單一工藝"
                    onChange={(e) =>
                      setCrafts({ ...crafts, [p.id]: e.target.value })
                    }
                  />
                </label>
                <button
                  type="button"
                  className="outline"
                  disabled={busy || price === null || !craft.trim()}
                  onClick={() => {
                    if (
                      window.confirm(
                        `確認將「${p.name}」以「${craft.trim()}」轉入飯製，套用統一售價 NT$ ${price}，並從一般訂購表單移出？既有訂單會保留。`,
                      )
                    )
                      onMigrate(p.id, craft.trim());
                  }}
                >
                  確認整筆轉入
                </button>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
