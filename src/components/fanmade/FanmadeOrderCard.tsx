import { useState } from "react";
import { Save, Trash2 } from "lucide-react";
import { OrderProductCard } from "@/components/order-management/OrderProductCard";
import { ProductNameField } from "@/components/order-management/ProductNameField";
import { AvailabilitySwitch } from "@/components/order-management/AvailabilitySwitch";
import type { FanmadeProduct } from "@/lib/fanmade/types";
import type { FanmadeAction } from "@/lib/fanmade/validation";
import { fanmadeMediaUrl } from "@/lib/fanmade/media";
import { FanmadeVideoControl, FanmadeVideoTile } from "./FanmadeVideoControl";

export function FanmadeOrderCard({
  product: p,
  price,
  formId,
  busy,
  onAction,
  onVideo,
  onImage,
  imageBusy = false,
  videoBusy = false,
  onError,
}: {
  product: FanmadeProduct;
  price: number | null;
  formId?: number;
  busy: boolean;
  onAction: (input: FanmadeAction) => Promise<boolean | undefined>;
  onVideo: (file: File) => Promise<void>;
  onImage: (file: File) => Promise<void>;
  imageBusy?: boolean;
  videoBusy?: boolean;
  onError: (message: string) => void;
}) {
  const [limit, setLimit] = useState(String(p.maxQuantity ?? 99));
  const name = p.title + "｜" + p.craft;
  const input =
    "h-10 w-full min-w-0 rounded-[8px] border border-line bg-white px-3 text-[16px] font-medium lg:text-[13px]";
  const changed = Number(limit) !== (p.maxQuantity ?? 99);
  const revision = { productId: p.id, updatedAt: p.updatedAt };
  return (
    <OrderProductCard
      enabled={p.active}
      name={name}
      metadata={[p.sku, p.ip].join(" · ")}
      image={fanmadeMediaUrl(
        "product-images",
        p.imagePaths[1] || p.imagePaths[0],
      )}
      onImage={(file) => void onImage(file)}
      imageBusy={imageBusy}
      media={
        <FanmadeVideoTile
          product={p}
          busy={busy}
          uploading={videoBusy}
          onVideo={(file) => void onVideo(file)}
          onError={onError}
        />
      }
      summary={
        <>
          <AvailabilitySwitch
            inline
            hideLabel
            label={name + "開放訂購"}
            enabled={p.active}
            busy={false}
            disabled={busy}
            enabledText="開放訂購"
            disabledText="暫停訂購"
            onToggle={() => {
              if (
                window.confirm(
                  `確定${p.active ? "暫停" : "重新開放"}「${name}」在所有飯製表單的訂購？既有訂單不受影響。`,
                )
              )
                void onAction({
                  action: "active",
                  ...revision,
                  active: !p.active,
                });
            }}
          />
          <div className="mt-1 text-[12px] text-muted">
            待出貨 {p.reserved} 張
          </div>
          {(p.videoStatus === "ready" || p.videoStatus === "failed") && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
              <FanmadeVideoControl product={p} />
              {p.videoStatus === "failed" && (
                <button
                  type="button"
                  className="outline text-[12px]"
                  disabled={busy}
                  onClick={() =>
                    void onAction({ action: "retry_video", ...revision })
                  }
                >
                  重試影片轉檔
                </button>
              )}
            </div>
          )}
          {p.videoError && (
            <p className="mt-1 text-[12px] text-danger">{p.videoError}</p>
          )}
        </>
      }
      actions={
        <>
          {formId && p.listed && (
            <button
              type="button"
              className="outline size-9 p-0"
              disabled={busy || !p.active}
              aria-label={"將 " + name + " 移出訂購"}
              onClick={() => {
                if (
                  window.confirm(
                    `確定從目前表單移出「${name}」？既有訂單會保留。`,
                  )
                )
                  void onAction({
                    action: "publish",
                    formId,
                    productIds: [p.id],
                    remove: true,
                  });
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </>
      }
    >
      <ProductNameField
        label={name + "商品名稱"}
        value={p.title}
        suffix={p.craft}
        suffixLabel={name + "工藝"}
        busy={busy}
        onSave={(title, craft) =>
          onAction({ action: "edit", ...revision, title, craft })
        }
      />
      <label className="min-w-0">
        <span className="mb-1 block text-[11px] font-bold text-dark">
          統一售價 (TWD)
        </span>
        <input
          className={input + " bg-light"}
          value={price ?? ""}
          placeholder="尚未設定"
          readOnly
        />
      </label>
      <div className="min-w-0">
        <label>
          <span className="mb-1 block text-[11px] font-bold text-dark">
            單次限購數量
          </span>
          <input
            type="number"
            className={input}
            min={1}
            max={99}
            value={limit}
            disabled={busy || !formId || !p.listed}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
        {changed && formId && (
          <button
            type="button"
            className="outline mt-1"
            disabled={
              busy || !Number.isInteger(+limit) || +limit < 1 || +limit > 99
            }
            onClick={() =>
              void onAction({
                action: "limit",
                formId,
                productId: p.id,
                maxQuantity: +limit,
              })
            }
          >
            <Save size={14} />
            儲存上限
          </button>
        )}
      </div>
    </OrderProductCard>
  );
}
