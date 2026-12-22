import { useMemo, useState, type ReactNode } from "react";
import { Check, Filter, ImageIcon, Plus } from "lucide-react";
import type { Product } from "@/lib/types";
import {
  CatalogScopeFilter,
  ProductCatalog,
  ProductCatalogRow,
} from "./ProductCatalog";
const currency = new Intl.NumberFormat("zh-TW", {
  style: "currency",
  currency: "TWD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

type Item = Pick<
  Product,
  | "name"
  | "dbId"
  | "id"
  | "stock"
  | "work"
  | "category"
  | "source"
  | "inventoryKind"
  | "thumbnail"
  | "image"
> & { price?: number };
export function InventoryProductPicker<T extends Item>({
  products,
  selectedIds,
  onToggle,
  onAddAll,
  title = "帶入既有商品資料",
  legacy = false,
  busy = false,
  renderItem,
  onSearch,
  canAdd,
}: {
  products: T[];
  selectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onAddAll: (items: T[]) => void;
  title?: string;
  legacy?: boolean;
  busy?: boolean;
  renderItem?: (item: T) => ReactNode;
  onSearch?: (query: string) => void;
  canAdd?: (item: T) => boolean;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("全部");
  const [scopeFilter, setScopeFilter] = useState<
    "all" | "selected" | "unselected"
  >("all");
  // Distinct categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ["全部", ...Array.from(set)];
  }, [products]);

  // Filtered inventory products for the picker
  const filteredInventoryProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (p.inventoryKind === "fanmade") return false;
      if (!p.dbId) return false;
      const isSelected = selectedIds.has(p.dbId);

      if (scopeFilter === "selected" && !isSelected) return false;
      if (scopeFilter === "unselected" && isSelected) return false;
      if (categoryFilter !== "全部" && p.category !== categoryFilter)
        return false;

      if (!q) return true;
      const text = [p.name, p.work, p.id, p.category, p.source]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [categoryFilter, products, scopeFilter, searchQuery, selectedIds]);

  return (
    <ProductCatalog
      header={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="mb-0 text-[18px] font-bold text-dark">{title}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="outline text-[12px]"
              onClick={() =>
                onAddAll(
                  filteredInventoryProducts.filter((p) => !canAdd || canAdd(p)),
                )
              }
              disabled={
                busy ||
                filteredInventoryProducts.every(
                  (p) =>
                    (canAdd && !canAdd(p)) ||
                    (p.dbId && selectedIds.has(p.dbId)),
                )
              }
            >
              <Plus size={15} />
              加入所有篩選結果
            </button>
          </div>
        </div>
      }
      search={{
        value: searchQuery,
        onChange: (value) => {
          setSearchQuery(value);
          onSearch?.(value);
        },
        label: "搜尋品名、作品、SKU 或類別",
        placeholder: "搜尋品名、作品、SKU 或類別…",
        shortcut: !legacy,
      }}
      filters={
        <>
          <CatalogScopeFilter value={scopeFilter} onChange={setScopeFilter} />
          {(legacy || categories.length > 2) && (
            <div className="flex h-11 min-w-0 items-center gap-1 overflow-hidden rounded-[8px] border border-line p-1 sm:max-w-[190px]">
              <Filter size={14} className="ml-1.5 shrink-0 text-muted" />
              <select
                className="h-full min-w-0 flex-1 border-0 bg-transparent pr-2 text-[16px] font-medium text-dark outline-none sm:text-[12px]"
                aria-label="商品類別"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}
        </>
      }
    >
      {filteredInventoryProducts.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-muted">
          沒有符合條件的商品資料
        </p>
      ) : (
        filteredInventoryProducts.map((product) => {
          const id = product.dbId;
          if (!id) return null;
          const custom = renderItem?.(product);
          if (custom) return custom;
          const isSelected = selectedIds.has(id);

          return (
            <ProductCatalogRow key={id} selected={isSelected}>
              <div className="flex min-w-0 items-center gap-3">
                {product.thumbnail || product.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="size-11 shrink-0 rounded-[8px] bg-light object-cover border border-line"
                    src={product.thumbnail || product.image}
                    alt=""
                  />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-[8px] bg-light text-muted border border-line">
                    <ImageIcon size={18} aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <b className="block truncate text-[13px] text-dark">
                    {product.name}
                  </b>
                  <small className="block truncate text-[11px] text-muted">
                    {[
                      product.id,
                      product.work,
                      product.price != null
                        ? "原價 " + currency.format(product.price)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    {!legacy && (
                      <>
                        ·{" "}
                        <span
                          className={
                            product.stock > 0
                              ? "text-success"
                              : "text-amber-600"
                          }
                        >
                          {product.stock > 0
                            ? `主檔庫存 ${product.stock}（訂購不扣）`
                            : "尚未入庫（可預購）"}
                        </span>
                      </>
                    )}
                  </small>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isSelected ? (
                  <button
                    type="button"
                    className="outline text-[12px] text-primary hover:text-danger hover:border-danger hover:bg-danger-soft"
                    disabled={busy}
                    onClick={() => onToggle(id)}
                  >
                    <Check size={14} className="text-primary" />
                    {legacy ? "已選入" : "已在訂購頁"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="outline text-[12px]"
                    disabled={busy}
                    onClick={() => onToggle(id)}
                  >
                    <Plus size={14} />
                    {legacy ? "加入轉入清單" : "加入訂購"}
                  </button>
                )}
              </div>
            </ProductCatalogRow>
          );
        })
      )}
    </ProductCatalog>
  );
}
