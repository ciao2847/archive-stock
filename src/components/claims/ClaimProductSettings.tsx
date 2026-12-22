"use client";
import { ProductSelectionHeader } from "@/components/order-management/ProductSelectionHeader";

import { useDeadlineClock } from "@/hooks/useDeadlineClock";
import { hasClaimFormDeadlinePassed } from "@/lib/claim-form-availability";
import { AvailabilitySwitch } from "@/components/order-management/AvailabilitySwitch";
import { Spinner } from "@/components/ui/Spinner";

import { InventoryProductPicker } from "@/components/order-management/InventoryProductPicker";
import { OrderProductCard } from "@/components/order-management/OrderProductCard";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clipboard,
  ExternalLink,
  Link2,
  Merge,
  PackagePlus,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";

import { PreorderTextImport } from "./preorder-import/PreorderTextImport";
import { MergePreorderDialog } from "@/components/products/MergePreorderDialog";
import type { ProductMergePreview } from "@/lib/product-merge";
import { EditProduct } from "@/components/products/EditProduct";
import {
  buildPreorderProductName,
  suggestPreorderWorkName,
} from "@/lib/preorder-product-name";
import { ProductNameField } from "@/components/order-management/ProductNameField";
import { NewProduct } from "@/components/products/NewProduct";
import { SharedImageOptions } from "@/components/products/SharedImageOptions";
import type { ClaimFormSettings } from "@/lib/claims";
import type { Product } from "@/lib/types";
import {
  setProductImage,
  setProductName,
  uploadProductImages,
} from "@/lib/api/products";
import { createProductImageVariants } from "@/lib/product-images";
import { validateProductImage } from "@/components/products/product-image-validation";

const currency = new Intl.NumberFormat("zh-TW", {
  style: "currency",
  currency: "TWD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export type ProductDraft = {
  price: string;
  maxQuantity: string;
  isEnabled: boolean;
};

export function defaultProductDraft(product: Product): ProductDraft {
  return {
    price: String(product.price),
    maxQuantity: "20",
    isEnabled: true,
  };
}

export interface ClaimProductSettingsProps {
  ownerId: string;
  inventoryName: string;
  products: Product[];
  form: ClaimFormSettings | null;
  title: string;
  setTitle: (val: string) => void;
  description: string;
  setDescription: (val: string) => void;
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
  closesAt: string;
  setClosesAt: (val: string) => void;
  selectedIds: Set<string>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  productDrafts: Record<string, ProductDraft>;
  setProductDrafts: React.Dispatch<
    React.SetStateAction<Record<string, ProductDraft>>
  >;
  saving: boolean;
  error: string;
  savedMessage: string;
  onSave: () => Promise<void>;
  publicPath: string;
  onReloadProducts?: () => Promise<void>;
  onProductsMerged?: () => Promise<void>;
  onNavigateToSubmissions?: () => void;
  onDeleteForm?: () => void;
  deletingForm?: boolean;
  onCancelNew?: () => void;
}

export function ClaimProductSettings({
  ownerId,
  inventoryName,
  products,
  form,
  title,
  setTitle,
  description,
  setDescription,
  isOpen,
  setIsOpen,
  closesAt,
  setClosesAt,
  selectedIds,
  setSelectedIds,
  productDrafts,
  setProductDrafts,
  saving,
  error,
  savedMessage,
  onSave,
  publicPath,
  onReloadProducts,
  onProductsMerged,
  onNavigateToSubmissions,
  onDeleteForm,
  deletingForm = false,
  onCancelNew,
}: ClaimProductSettingsProps) {
  const deadlineNow = useDeadlineClock([closesAt]);
  const deadlinePassed = hasClaimFormDeadlinePassed(closesAt, deadlineNow);
  const acceptingOrders = isOpen && !deadlinePassed;
  const [showBasicSettings, setShowBasicSettings] = useState(true);
  const [creatingPreorder, setCreatingPreorder] = useState(false);
  const [creatingOptions, setCreatingOptions] = useState(false);
  const [importingPreorders, setImportingPreorders] = useState(false);
  const [batchMessage, setBatchMessage] = useState("");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [copied, setCopied] = useState(false);
  const [mergingProduct, setMergingProduct] = useState<Product | null>(null);
  const [uploadingImageId, setUploadingImageId] = useState<string | null>(null);
  const [imageError, setImageError] = useState("");
  async function renameProduct(product: Product, name: string) {
    if (!product.dbId) return;
    setImageError("");
    try {
      const result = await setProductName(product.dbId, name);
      await onReloadProducts?.();
      setBatchMessage(`已將商品名稱改為「${result.name}」。`);
    } catch (cause) {
      setImageError(
        `${product.name}：${cause instanceof Error ? cause.message : "名稱儲存失敗，請重試"}`,
      );
    }
  }
  async function replaceImage(product: Product, file: File) {
    if (!product.dbId || uploadingImageId) return;
    const invalid = validateProductImage(file);
    if (invalid) {
      setImageError(`${product.name}：${invalid}`);
      return;
    }
    setUploadingImageId(product.dbId);
    setImageError("");
    try {
      const variants = await createProductImageVariants(file);
      const uploaded = await uploadProductImages(
        variants.main,
        variants.thumbnail,
      );
      await setProductImage(product.dbId, uploaded.paths as [string, string]);
      await onReloadProducts?.();
      setBatchMessage(`已更新「${product.name}」的商品圖片。`);
    } catch (cause) {
      setImageError(
        `${product.name}：${cause instanceof Error ? cause.message : "圖片上傳失敗，請重試"}`,
      );
    } finally {
      setUploadingImageId(null);
    }
  }
  const hasUnsavedProducts =
    !form ||
    form.products.length !== selectedIds.size ||
    form.products.some((listing) => {
      const draft = productDrafts[listing.productId];
      return (
        !selectedIds.has(listing.productId) ||
        (draft &&
          (Number(draft.price) !== listing.price ||
            Number(draft.maxQuantity) !== listing.maxQuantity ||
            draft.isEnabled !== listing.isEnabled))
      );
    });
  async function finishMerge(result: ProductMergePreview) {
    const listing = result.forms.find(
      (entry) => entry.id === form?.id,
    )?.listing;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.delete(result.source.id) && listing) next.add(result.target.id);
      return next;
    });
    setProductDrafts((current) => {
      const next = { ...current };
      delete next[result.source.id];
      if (listing)
        next[result.target.id] = {
          price: String(listing.price),
          maxQuantity: String(listing.maxQuantity),
          isEnabled: listing.isEnabled,
        };
      return next;
    });
    await onReloadProducts?.();
    await onProductsMerged?.();
    setBatchMessage(
      `已將 ${result.source.sku} 合併至 ${result.target.sku}，庫存數量不變。`,
    );
  }

  // Map products by their dbId for quick lookup
  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products.filter((p) => p.inventoryKind !== "fanmade")) {
      if (p.dbId) map.set(p.dbId, p);
    }
    return map;
  }, [products]);

  // Currently selected products list
  const selectedProductList = useMemo(() => {
    const list: Array<{ product: Product; draft: ProductDraft }> = [];
    for (const id of selectedIds) {
      const product = productMap.get(id);
      if (product) {
        list.push({
          product,
          draft: productDrafts[id] ?? defaultProductDraft(product),
        });
      }
    }
    return list;
  }, [productDrafts, productMap, selectedIds]);

  // Validation checks
  const invalidProducts = useMemo(() => {
    const invalid: string[] = [];
    for (const { product, draft } of selectedProductList) {
      const missingItem =
        selectedProductList.length > 1 &&
        product.preorderItemName !== undefined &&
        !product.preorderItemName.trim();
      const nameValid =
        product.name.trim().length > 0 && product.name.length <= 300;
      const priceNum =
        draft.price.trim() === "" ? Number.NaN : Number(draft.price);
      const priceValid =
        Number.isFinite(priceNum) &&
        priceNum >= 0 &&
        priceNum <= 9_999_999_999.99 &&
        Math.abs(priceNum * 100 - Math.round(priceNum * 100)) < 1e-7;
      const qtyNum =
        draft.maxQuantity.trim() === ""
          ? Number.NaN
          : Number(draft.maxQuantity);
      const qtyValid = Number.isInteger(qtyNum) && qtyNum >= 1 && qtyNum <= 99;

      if (missingItem || !nameValid || !priceValid || !qtyValid) {
        invalid.push(product.name);
      }
    }
    return invalid;
  }, [selectedProductList]);

  const hasInvalidProductSettings = invalidProducts.length > 0;

  function updateDraft(
    productId: string,
    field: keyof ProductDraft,
    value: string,
  ) {
    setProductDrafts((prev) => {
      const product = productMap.get(productId);
      const currentDraft =
        prev[productId] ??
        (product
          ? defaultProductDraft(product)
          : {
              price: "0",
              maxQuantity: "20",
              isEnabled: true,
            });
      return {
        ...prev,
        [productId]: {
          ...currentDraft,
          [field]: value,
        },
      };
    });
  }

  function toggleProductAvailability(productId: string) {
    setProductDrafts((prev) => {
      const product = productMap.get(productId);
      const currentDraft =
        prev[productId] ??
        (product
          ? defaultProductDraft(product)
          : {
              price: "0",
              maxQuantity: "20",
              isEnabled: true,
            });
      return {
        ...prev,
        [productId]: {
          ...currentDraft,
          isEnabled: !currentDraft.isEnabled,
        },
      };
    });
  }

  function toggleProduct(productId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
        const product = productMap.get(productId);
        if (product && !productDrafts[productId]) {
          setProductDrafts((curr) => ({
            ...curr,
            [productId]: defaultProductDraft(product),
          }));
        }
      }
      return next;
    });
  }

  function removeSelectedProduct(productId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(productId);
      return next;
    });
  }

  function resetProductDraft(productId: string) {
    const product = productMap.get(productId);
    if (!product) return;
    setProductDrafts((prev) => ({
      ...prev,
      [productId]: defaultProductDraft(product),
    }));
  }

  function addAllFiltered(filteredInventoryProducts: Product[]) {
    const toAdd = filteredInventoryProducts.filter(
      (p) => p.dbId && !selectedIds.has(p.dbId),
    );
    if (toAdd.length === 0) return;

    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of toAdd) {
        if (p.dbId) next.add(p.dbId);
      }
      return next;
    });

    setProductDrafts((prev) => {
      const next = { ...prev };
      for (const p of toAdd) {
        if (p.dbId && !next[p.dbId]) {
          next[p.dbId] = defaultProductDraft(p);
        }
      }
      return next;
    });
  }

  function clearAllSelected() {
    if (selectedIds.size === 0) return;
    if (
      window.confirm(
        "確定要清空所有已選入訂購的商品嗎？（既有訂購訂單紀錄不受影響）",
      )
    ) {
      setSelectedIds(new Set());
    }
  }

  async function copyLink() {
    if (!publicPath) return;
    const url = `${window.location.origin}${publicPath}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("複製以下訂購連結", url);
    }
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 lg:pb-28">
      {/* Top Banner with Quick Actions */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-[8px] border border-line bg-white p-5 shadow-sm">
        <div className="min-w-0">
          <span className="eyebrow">訂購頁專用商品設定 · {inventoryName}</span>
          <h2 className="mb-0 mt-1 break-words text-[20px] font-bold text-dark">
            {form ? `${form.title}｜公開訂購設定` : "新增 IP 訂購頁"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCancelNew && !form && (
            <button
              type="button"
              className="outline text-[13px]"
              onClick={onCancelNew}
              disabled={saving}
            >
              取消新增
            </button>
          )}
          {onDeleteForm && form && (
            <button
              type="button"
              className="outline text-[13px] text-danger hover:border-danger hover:bg-danger-soft"
              onClick={onDeleteForm}
              disabled={saving || deletingForm}
            >
              {deletingForm ? <Spinner size={15} /> : <Trash2 size={15} />}
              移除此 IP
            </button>
          )}
          {publicPath && (
            <>
              <button
                type="button"
                className="outline text-[13px]"
                onClick={() => void copyLink()}
              >
                {copied ? (
                  <Check size={15} className="text-success" />
                ) : (
                  <Clipboard size={15} />
                )}
                {copied ? "已複製連結" : "複製訂購連結"}
              </button>
              <a
                className="outline inline-flex items-center gap-1.5 text-[13px] no-underline"
                href={publicPath}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} />
                預覽公開頁
              </a>
            </>
          )}
          {onNavigateToSubmissions && (
            <button
              type="button"
              className="outline text-[13px]"
              onClick={onNavigateToSubmissions}
            >
              檢視顧客訂購明細
            </button>
          )}
          <button
            type="button"
            className="primary text-[13px]"
            disabled={saving || !title.trim() || hasInvalidProductSettings}
            onClick={() => void onSave()}
          >
            {saving ? <Spinner size={16} /> : <Send size={16} />}
            {saving ? "儲存中…" : form ? "儲存商品設定" : "發佈訂購頁"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-[8px] bg-danger-soft px-4 py-3 text-[13px] text-danger">
          <AlertCircle size={17} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedMessage && (
        <div className="flex items-center gap-2 rounded-[8px] bg-success-soft px-4 py-3 text-[13px] text-success">
          <Check size={17} className="shrink-0" />
          <span>{savedMessage}</span>
        </div>
      )}

      <section className="rounded-[8px] border border-[#cbdde9] bg-[#eef5fa] p-5 md:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-white text-[#5a87b1]">
            <PackagePlus size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="mb-0 text-[16px] font-bold text-[#29485f]">
              預購訂購不用先開庫存
            </h3>
          </div>
        </div>
        <ol className="mt-4 grid list-none gap-2 p-0 sm:grid-cols-4">
          {[
            "開放預購訂購",
            "截止並彙總數量",
            "依需求向車頭採購",
            "到貨後再入庫",
          ].map((step, index) => (
            <li
              key={step}
              className="flex items-center gap-2 rounded-[8px] bg-white/80 px-3 py-2 text-[12px] font-semibold text-[#355b79]"
            >
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#5a87b1] text-[10px] text-white">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      {/* Section 1: 表單基本資訊設定 (可收合/展開) */}
      <section className="rounded-[8px] border border-line bg-white p-4 shadow-sm md:p-6">
        <div className="flex min-w-0 items-start justify-between gap-3 sm:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-primary-soft text-primary">
              <Link2 size={18} />
            </span>
            <div className="min-w-0">
              <h3 className="mb-0 text-[17px] font-bold text-dark">
                表單資訊與規則
              </h3>
              <p className="mb-0 text-[12px] text-muted">
                買家進入訂購頁看到的標題、說明與截止狀態
              </p>
            </div>
          </div>
          <button
            type="button"
            className="outline size-10 shrink-0 p-0"
            onClick={() => setShowBasicSettings((v) => !v)}
            aria-expanded={showBasicSettings}
            aria-label={showBasicSettings ? "收合表單設定" : "展開表單設定"}
            title={showBasicSettings ? "收合表單設定" : "展開表單設定"}
          >
            <ChevronDown
              size={18}
              className={`transition-transform ${showBasicSettings ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {showBasicSettings && (
          <div className="mt-5 grid gap-4 border-t border-line/70 pt-5 md:grid-cols-2">
            <label className="block md:col-span-2">
              <span className="mb-1.5 block text-[13px] font-semibold text-dark">
                IP 名稱／訂購標題 <span className="text-danger">*</span>
              </span>
              <input
                className="min-h-11 w-full rounded-[8px] border border-line px-3 text-[16px] sm:text-[14px]"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="例：蜘蛛人"
              />
            </label>

            <label className="block md:col-span-2">
              <span className="mb-1.5 block text-[13px] font-semibold text-dark">
                表單說明與購物須知
              </span>
              <textarea
                className="min-h-24 w-full resize-y rounded-[8px] border border-line px-3 py-2 text-[16px] sm:text-[13px]"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                placeholder="填寫截止日期、付款規則、取貨方式或到貨提醒…"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-dark">
                自動截止時間（選填）
              </span>
              <input
                className="min-h-11 w-full min-w-0 max-w-full rounded-[8px] border border-line px-3 text-[16px] sm:text-[13px]"
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
              />
              <small className="mt-1 block text-[11px] text-muted">
                {deadlinePassed
                  ? "已到截止時間，請延後或清除截止時間後再開放訂購。"
                  : "到達指定時間後自動關閉訂購，開關也會同步關閉。"}
              </small>
            </label>

            <AvailabilitySwitch
              label="接受消費者訂購"
              enabled={acceptingOrders}
              busy={saving}
              disabled={deadlinePassed}
              enabledText="接收中"
              disabledText={deadlinePassed ? "已截止" : "已暫停"}
              onToggle={() => setIsOpen(!acceptingOrders)}
            />

            {onDeleteForm && form && (
              <div className="flex flex-col gap-2 rounded-[8px] border border-danger/25 bg-danger-soft/40 p-4 sm:flex-row sm:items-center sm:justify-between md:col-span-2">
                <div>
                  <h4 className="mb-0 text-[14px] font-bold text-danger">
                    危險操作：移除此 IP 訂購頁
                  </h4>
                  <p className="mb-0 text-[12px] text-muted">
                    {`移除後將刪除「${form.title}」的商品設定、公開連結與全部顧客訂購紀錄，且無法復原。`}
                  </p>
                </div>
                <button
                  type="button"
                  className="outline shrink-0 text-[13px] text-danger hover:border-danger hover:bg-danger-soft"
                  onClick={onDeleteForm}
                  disabled={saving || deletingForm}
                >
                  {deletingForm ? <Spinner size={15} /> : <Trash2 size={15} />}
                  移除此 IP 訂購頁
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: 訂購專用商品清單 (已選入的商品與專屬設定) */}
      <section className="rounded-[8px] border border-line bg-white p-4 shadow-sm md:p-6">
        <ProductSelectionHeader
          title="預購訂購商品"
          count={selectedProductList.length}
          onImageBatch={
            onReloadProducts ? () => setCreatingOptions(true) : undefined
          }
          onTextBatch={
            onReloadProducts ? () => setImportingPreorders(true) : undefined
          }
          batchDisabled={saving}
          onClear={clearAllSelected}
          onCreate={() => setCreatingPreorder(true)}
          createLabel="新增預購商品"
          createHint="（不用先開庫存）"
        />

        {onReloadProducts && (
          <p className="mb-0 mt-3 text-[12px] leading-6 text-muted">
            單品可沿用「新增預購商品」；一張圖有多個款式時，可選用「整圖多款上架」，只填一次統一價格與款式名稱。兩種商品可放在同一份訂購頁。
          </p>
        )}
        {batchMessage && (
          <p role="status" className="mt-3 text-[13px] text-primary">
            {batchMessage}
          </p>
        )}
        {imageError && (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {imageError}
          </p>
        )}
        {hasUnsavedProducts &&
          onProductsMerged &&
          selectedProductList.some(
            ({ product }) =>
              product.stock === 0 &&
              !product.hasInventoryHistory &&
              !product.primaryLocationCode &&
              product.location === "未指定",
          ) && (
            <p className="mt-3 text-[13px] text-muted">
              若要將重複預售商品合併至庫存，請先儲存商品設定。
            </p>
          )}
        {/* Selected Products Table / Cards */}
        {selectedProductList.length === 0 ? (
          <div className="rounded-[8px] bg-light p-8 text-center text-muted">
            <PackagePlus size={36} className="mx-auto mb-2 text-muted/60" />
            <p className="mb-1 font-semibold text-dark">目前尚未加入公開商品</p>
          </div>
        ) : (
          <div className="mt-3 space-y-2 md:mt-4 md:space-y-3">
            {selectedProductList.map(({ product, draft }) => {
              const id = product.dbId!;
              const isModified =
                draft.price !== String(product.price) ||
                draft.maxQuantity !== "20" ||
                !draft.isEnabled;

              return (
                <OrderProductCard
                  key={id}
                  enabled={draft.isEnabled}
                  image={product.thumbnail || product.image}
                  onImage={
                    onReloadProducts
                      ? (file) => void replaceImage(product, file)
                      : undefined
                  }
                  imageBusy={uploadingImageId === id}
                  name={product.name}
                  metadata={[product.id, product.work, product.size]
                    .filter(Boolean)
                    .join(" · ")}
                  summary={
                    <>
                      {" "}
                      <AvailabilitySwitch
                        inline
                        hideLabel
                        label={`${product.name}開放訂購`}
                        enabled={draft.isEnabled}
                        busy={false}
                        disabled={saving}
                        enabledText="開放訂購"
                        disabledText="暫停訂購"
                        onToggle={() => toggleProductAvailability(id)}
                      />
                      <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-muted sm:mt-1 sm:gap-2 sm:text-[12px]">
                        <span className="shrink-0">
                          原價 {currency.format(product.price)}
                        </span>
                        <span className="shrink-0">·</span>
                        <span
                          className={`min-w-0 truncate font-medium ${
                            product.stock > 0
                              ? "text-success"
                              : "text-amber-600"
                          }`}
                        >
                          <span className="sm:hidden">
                            {product.stock > 0
                              ? `現貨 ${product.stock}`
                              : "預購未入庫"}
                          </span>
                          <span className="hidden sm:inline">
                            {product.stock > 0
                              ? `主檔現貨 ${product.stock} 件（訂購不扣）`
                              : "預購｜尚未入庫"}
                          </span>
                        </span>
                      </div>
                    </>
                  }
                  actions={
                    <>
                      {" "}
                      {onReloadProducts && (
                        <button
                          type="button"
                          className="outline size-9 p-0"
                          aria-label={`編輯 ${product.name} 的商品資訊`}
                          title="編輯商品資訊"
                          onClick={() => setEditingProduct(product)}
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {product.stock === 0 &&
                        !product.hasInventoryHistory &&
                        !product.primaryLocationCode &&
                        product.location === "未指定" &&
                        onProductsMerged && (
                          <button
                            type="button"
                            className="outline size-9 p-0"
                            disabled={saving || hasUnsavedProducts}
                            title={
                              hasUnsavedProducts
                                ? "請先儲存商品設定，再進行合併"
                                : "合併至庫存商品"
                            }
                            aria-label={`將 ${product.name} 合併至庫存商品`}
                            onClick={() => setMergingProduct(product)}
                          >
                            <Merge size={15} />
                          </button>
                        )}
                      {isModified && (
                        <button
                          type="button"
                          className="outline size-9 p-0"
                          title="還原為庫藏原設定"
                          aria-label={`還原 ${product.name} 為庫藏原設定`}
                          onClick={() => resetProductDraft(id)}
                        >
                          <RotateCcw size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="outline size-9 p-0 text-danger hover:border-danger hover:bg-danger-soft"
                        title="移出訂購"
                        aria-label={`將 ${product.name} 移出訂購`}
                        onClick={() => removeSelectedProduct(id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  }
                >
                  {" "}
                  <ProductNameField
                    label={`${product.name}商品名稱`}
                    value={product.preorderItemName ?? product.name}
                    prefix={
                      product.preorderItemName !== undefined
                        ? buildPreorderProductName(
                            product.country,
                            product.work,
                          )
                        : undefined
                    }
                    required={product.preorderItemName === undefined}
                    busy={saving || !onReloadProducts}
                    error={
                      selectedProductList.length > 1 &&
                      product.preorderItemName === ""
                        ? "缺少品項名稱"
                        : undefined
                    }
                    onSave={(name) => renameProduct(product, name)}
                  />
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-dark">
                      訂購金額 (TWD)
                    </span>
                    <input
                      className="h-10 w-full min-w-0 rounded-[8px] border border-line bg-white px-3 text-[16px] font-medium lg:text-[13px]"
                      type="number"
                      min="0"
                      max="9999999999.99"
                      step="0.01"
                      value={draft.price}
                      onChange={(e) => updateDraft(id, "price", e.target.value)}
                      aria-label={`${product.name}訂購金額`}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-bold text-dark">
                      單次限購數量
                    </span>
                    <input
                      className="h-10 w-full min-w-0 rounded-[8px] border border-line bg-white px-3 text-[16px] font-medium lg:text-[13px]"
                      type="number"
                      min="1"
                      max="99"
                      step="1"
                      value={draft.maxQuantity}
                      onChange={(e) =>
                        updateDraft(id, "maxQuantity", e.target.value)
                      }
                      aria-label={`${product.name}單次數量上限`}
                    />
                  </label>
                </OrderProductCard>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: 從既有商品主檔帶入訂購資料 */}
      <InventoryProductPicker
        products={products}
        selectedIds={selectedIds}
        onToggle={toggleProduct}
        onAddAll={addAllFiltered}
      />

      {/* Keep actions in normal flow on small screens so they never cover content. */}
      <div className="claim-fixed-actions rounded-[8px] border border-line bg-white lg:rounded-none lg:border-x-0 lg:border-b-0 lg:bg-white/95 lg:backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-9">
          <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
            <span className="text-[13px] font-semibold text-dark">
              已設定 {selectedProductList.length} 項公開商品
            </span>
            {hasInvalidProductSettings && (
              <span className="flex items-center gap-1 text-[12px] font-semibold text-danger">
                <AlertCircle size={15} className="shrink-0" />
                請確認商品名稱、品項名稱、金額與數量上限
              </span>
            )}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {publicPath && (
              <a
                className="outline min-h-10 flex-1 justify-center text-[13px] no-underline sm:flex-none"
                href={publicPath}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} />
                預覽前台
              </a>
            )}
            {onCancelNew && !form && (
              <button
                type="button"
                className="outline min-h-10 flex-1 justify-center text-[13px] sm:flex-none"
                onClick={onCancelNew}
                disabled={saving}
              >
                取消新增
              </button>
            )}
            <button
              type="button"
              className="primary min-h-10 flex-1 justify-center sm:min-w-[150px] sm:flex-none"
              disabled={saving || !title.trim() || hasInvalidProductSettings}
              onClick={() => void onSave()}
            >
              {saving ? <Spinner size={17} /> : <Send size={17} />}
              {saving ? "儲存中…" : form ? "儲存商品設定" : "發佈訂購頁"}
            </button>
          </div>
        </div>
      </div>

      {creatingOptions && (
        <SharedImageOptions
          key={`${ownerId}:${form?.id ?? title}`}
          ownerId={ownerId}
          contextKey={form ? String(form.id) : `draft:${title}`}
          initialWorkName={suggestPreorderWorkName(title)}
          onClose={() => setCreatingOptions(false)}
          onCreated={async (ids) => {
            await onReloadProducts?.();
            setSelectedIds((current) => new Set([...current, ...ids]));
            setBatchMessage(
              `已建立並加入 ${ids.length} 個共用圖片的款式，請儲存商品設定或發佈訂購頁。`,
            );
          }}
        />
      )}
      {mergingProduct && (
        <MergePreorderDialog
          source={mergingProduct}
          products={products}
          ownerId={ownerId}
          onClose={() => setMergingProduct(null)}
          onMerged={finishMerge}
        />
      )}
      {editingProduct && (
        <EditProduct
          preorderOnly
          product={editingProduct}
          onClose={() => setEditingProduct(null)}
          onUpdated={async () => {
            await onReloadProducts?.();
            setEditingProduct(null);
          }}
        />
      )}
      {importingPreorders && (
        <PreorderTextImport
          ownerId={ownerId}
          contextKey={form ? String(form.id) : `draft:${title}`}
          initialWorkName={
            selectedProductList.find(
              ({ product }) => product.preorderItemName !== undefined,
            )?.product.work || suggestPreorderWorkName(title)
          }
          existingItemCount={selectedProductList.length}
          onClose={() => setImportingPreorders(false)}
          onCreated={async (ids) => {
            await onReloadProducts?.();
            setSelectedIds((current) => new Set([...current, ...ids]));
            setBatchMessage(
              `已建立並加入 ${ids.length} 項預購商品，請儲存商品設定或發佈訂購頁。`,
            );
          }}
        />
      )}
      {/* New Preorder Product Drawer */}
      {creatingPreorder && (
        <NewProduct
          ownerId={ownerId}
          initialStock={0}
          initialLocation=""
          title="新增訂購預購商品"
          preorderOnly
          initialWorkName={
            selectedProductList.find(
              ({ product }) => product.preorderItemName !== undefined,
            )?.product.work || suggestPreorderWorkName(title)
          }
          requireItemName={selectedProductList.length > 0}
          onClose={() => setCreatingPreorder(false)}
          onCreated={async (newProductId) => {
            if (onReloadProducts) {
              await onReloadProducts();
            }
            if (newProductId) {
              setSelectedIds((prev) => new Set([...prev, newProductId]));
            }
          }}
        />
      )}
    </div>
  );
}
