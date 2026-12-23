"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, X } from "lucide-react";
import { useBackAction } from "@/components/navigation/BackNavigation";
import { TypedDeleteDialog } from "@/components/ui/TypedDeleteDialog";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { fanmadeMediaUrl } from "@/lib/fanmade/media";
import {
  managePackingAddons,
  packingAddonTotal,
  type PackingAddon,
  type PackingAddonProduct,
  type PackingAddonRequest,
} from "@/lib/packing-addons";
import type { Product } from "@/lib/types";
import styles from "../../../styles/components/packing/PackingAddonsPanel.module.scss";

const paymentLabels: Record<string, string> = {
  cash: "現金",
  transfer: "轉帳",
  card: "刷卡",
  other: "其他",
};
const money = (amount: number) =>
  `NT$ ${amount.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`;
export type AddonScan = { value: string; id: string };

export function PackingAddonsPanel({
  packageId,
  customerName,
  scan,
  products,
  onChanged,
  onBlocked,
  onBusy,
  onAddonsChange,
}: {
  packageId: string;
  customerName: string;
  scan: AddonScan | null;
  products: Product[];
  onChanged: () => Promise<void>;
  onBlocked: (blocked: boolean) => void;
  onBusy: (busy: boolean) => void;
  /** 追加清單每次變動都回報，讓右側「客人訂單商品」一起列出本次追加。 */
  onAddonsChange?: (addons: PackingAddon[]) => void;
}) {
  const [addons, setAddons] = useState<PackingAddon[]>([]);
  useEffect(() => {
    onAddonsChange?.(addons);
  }, [addons, onAddonsChange]);
  const [refund, setRefund] = useState<{
    addon: PackingAddon;
    requestId: string;
  } | null>(null);
  const [refundMethod, setRefundMethod] = useState("cash");
  const [candidate, setCandidate] = useState<PackingAddonProduct | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [method, setMethod] = useState<"cash" | "transfer" | "card" | "other">(
    "cash",
  );
  const [amount, setAmount] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const locked = useRef(false);
  const currentPackage = useRef<string | null>(packageId);
  useEffect(() => {
    currentPackage.current = packageId;
    return () => {
      currentPackage.current = null;
    };
  }, [packageId]);
  const pending = addons.filter((a) => a.state === "pending");
  const total = packingAddonTotal(addons);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await managePackingAddons({ action: "list", packageId });
      if (currentPackage.current !== packageId) return;
      if (!Array.isArray(data.addons))
        throw new Error("追加清單讀取失敗，請重新載入。");
      setAddons(data.addons);
      setLoaded(true);
    } finally {
      if (currentPackage.current === packageId) setLoading(false);
    }
  }, [packageId]);
  useEffect(() => {
    void load().catch((cause) =>
      setError(cause instanceof Error ? cause.message : "讀取追加清單失敗"),
    );
  }, [load]);
  useEffect(() => {
    onBusy(loading || busy || Boolean(candidate) || Boolean(refund));
  }, [loading, busy, candidate, refund, onBusy]);
  useEffect(() => {
    onBlocked(
      !loaded ||
        loading ||
        busy ||
        Boolean(candidate) ||
        Boolean(refund) ||
        pending.length > 0,
    );
  }, [loaded, loading, busy, candidate, pending.length, refund, onBlocked]);
  useEffect(() => {
    if (!scan) return;
    const controller = new AbortController();
    setBusy(true);
    setError("");
    void managePackingAddons<PackingAddonProduct>({
      action: "inspect",
      packageId,
      value: scan.value,
    })
      .then((product) => {
        if (!controller.signal.aborted) setCandidate(product);
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : "讀取追加商品失敗");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [scan, packageId]);
  async function mutate(input: PackingAddonRequest) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await managePackingAddons(input);
      if (currentPackage.current !== packageId) return;
      setAddons(result.addons);
      setCandidate(null);
      setRefund(null);
      setAmount("");
      setConfirmed(false);
      setMessage(
        input.action === "refund"
          ? "已保存退款紀錄並取消追加，預留庫存與掃碼標籤已釋放。"
          : input.action === "checkout"
            ? "追加款已登記收齊，商品已完成掃碼核對，將與原訂單一起包裝。"
            : input.action === "cancel"
              ? "已取消追加並釋放預留庫存。"
              : "已加入待收款清單，商品已預留。",
      );
      try {
        await onChanged();
      } catch {
        setError("操作已完成，請重新整理包裝進度。");
      }
      if (input.action === "checkout") {
        try {
          sessionStorage.removeItem(`packing-addon-payment:${packageId}`);
        } catch {
          /* retry identity also lives in the form */
        }
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "追加操作未完成，請使用原資料重試。",
      );
      try {
        await load();
        await onChanged();
      } catch {
        /* Keep the original error and retry identity. */
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function checkout() {
    if (
      !confirmed ||
      amount.trim() === "" ||
      Math.round(Number(amount) * 100) !== Math.round(total * 100) ||
      !pending.length
    )
      return;
    const payload = {
      action: "checkout" as const,
      packageId,
      orderIds: pending.map((a) => a.orderId).sort(),
      amount: total,
      method,
    };
    const signature = JSON.stringify(payload);
    let requestId = crypto.randomUUID();
    try {
      const saved = JSON.parse(
        sessionStorage.getItem(`packing-addon-payment:${packageId}`) || "null",
      );
      if (saved?.signature === signature && typeof saved.requestId === "string")
        requestId = saved.requestId;
      else
        sessionStorage.setItem(
          `packing-addon-payment:${packageId}`,
          JSON.stringify({ signature, requestId }),
        );
    } catch {
      /* Server also rejects paying an already paid order. */
    }
    void mutate({ ...payload, requestId });
  }
  const disabled = loading || busy;
  return (
    <section
      className={styles.panel}
      aria-label="本次追加商品"
      aria-busy={disabled}
    >
      <div className={styles.heading}>
        <h2>
          <Plus size={18} /> 本次追加商品
        </h2>
        <button
          type="button"
          className="outline"
          disabled={disabled}
          aria-label="重新載入追加清單"
          onClick={() => {
            setError("");
            void load().catch((cause) =>
              setError(cause instanceof Error ? cause.message : "讀取失敗"),
            );
          }}
        >
          <RefreshCw size={15} />
        </button>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {message && <p role="status">{message}</p>}
      {!addons.length && (
        <p>
          客人要加購時，切換「追加商品」再掃碼，或直接掃描原訂單以外的商品。
        </p>
      )}
      {addons.map((addon) => (
        <article className={styles.item} key={addon.orderId}>
          <div>
            <strong>{addon.name}</strong>
            <small>
              {addon.sku} · {addon.quantity} 件 · {money(addon.amount)}
            </small>
            <small>
              {addon.orderNo} ·{" "}
              {addon.state === "pending"
                ? "待收款／已預留"
                : addon.state === "paid"
                  ? `已收款／已核對 · ${paymentLabels[addon.paymentMethod || ""] || addon.paymentMethod}`
                  : addon.state === "refunded"
                    ? `已退款／已取消 · ${paymentLabels[addon.refundMethod || ""] || addon.refundMethod}`
                    : "已取消"}
            </small>
          </div>
          {addon.state === "pending" && (
            <button
              type="button"
              className="outline"
              disabled={disabled}
              onClick={() => {
                if (
                  window.confirm(
                    `取消追加 ${addon.name} × ${addon.quantity}？將釋放預留庫存。`,
                  )
                )
                  void mutate({
                    action: "cancel",
                    packageId,
                    orderId: addon.orderId,
                  });
              }}
            >
              取消追加
            </button>
          )}
          {addon.state === "paid" && (
            <button
              type="button"
              className="outline"
              disabled={disabled}
              onClick={() => {
                setRefundMethod(addon.paymentMethod || "cash");
                setRefund({ addon, requestId: crypto.randomUUID() });
              }}
            >
              登記退款並取消
            </button>
          )}
        </article>
      ))}
      {pending.length > 0 && (
        <div className={styles.payment}>
          <strong>追加應收 {money(total)}</strong>
          <label>
            付款方式
            <select
              value={method}
              disabled={disabled}
              onChange={(e) => {
                setMethod(e.target.value as typeof method);
                setConfirmed(false);
              }}
            >
              <option value="cash">現金</option>
              <option value="transfer">轉帳</option>
              <option value="card">刷卡</option>
              <option value="other">其他</option>
            </select>
          </label>
          <label>
            實收金額
            <input
              type="number"
              min="0"
              step="0.01"
              value={amount}
              disabled={disabled}
              onChange={(e) => {
                setAmount(e.target.value);
                setConfirmed(false);
              }}
            />
          </label>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={disabled}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            我已確認收到 {customerName} 的追加款 {money(total)}
          </label>
          <button
            type="button"
            className="primary"
            disabled={
              disabled ||
              !confirmed ||
              amount.trim() === "" ||
              Number(amount) !== total
            }
            onClick={checkout}
          >
            {busy ? "正在登記收款與核對…" : "確認收款並加入本次包裝"}
          </button>
          <small>須收齊追加款或取消追加後，才能完成包裝。</small>
        </div>
      )}
      {refund && (
        <TypedDeleteDialog
          title="確認追加退款並取消"
          confirmationText="退款"
          confirmLabel="已退款，取消追加"
          busyLabel="正在保存退款…"
          closeLabel="關閉追加退款"
          busy={busy}
          error={error}
          onClose={() => {
            if (!locked.current) setRefund(null);
          }}
          onConfirm={() =>
            void mutate({
              action: "refund",
              packageId,
              orderId: refund.addon.orderId,
              requestId: refund.requestId,
              amount: refund.addon.amount,
              method: refundMethod as "cash" | "transfer" | "card" | "other",
            })
          }
        >
          <p>
            {refund.addon.name} × {refund.addon.quantity}，退款金額{" "}
            {money(refund.addon.amount)}。
          </p>
          <p>
            請先實際退還款項，再輸入「退款」確認。系統會保存退款紀錄、取消追加，並釋放庫存與
            QR 標籤。
          </p>
          <label>
            退款方式
            <select
              aria-label="退款方式"
              value={refundMethod}
              disabled={busy}
              onChange={(e) => setRefundMethod(e.target.value)}
            >
              <option value="cash">現金</option>
              <option value="transfer">轉帳</option>
              <option value="card">刷卡</option>
              <option value="other">其他</option>
            </select>
          </label>
        </TypedDeleteDialog>
      )}
      {candidate && (
        <AddonProductDialog
          key={`${packageId}:${scan?.id}`}
          product={candidate}
          catalog={products}
          customerName={customerName}
          busy={busy}
          error={error}
          onClose={() => {
            if (!locked.current) setCandidate(null);
          }}
          onAdd={(quantity, unitPrice, requestId) =>
            void mutate({
              action: "add",
              packageId,
              value: candidate.value,
              quantity,
              unitPrice,
              requestId,
            })
          }
        />
      )}
    </section>
  );
}

function AddonProductDialog({
  product,
  catalog,
  customerName,
  busy,
  error,
  onClose,
  onAdd,
}: {
  product: PackingAddonProduct;
  catalog: Product[];
  customerName: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onAdd: (quantity: number, unitPrice: number, requestId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState(String(product.price));
  const [submitted, setSubmitted] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const source = catalog.find((p) => p.dbId === product.productId);
  const image =
    source?.thumbnail ||
    source?.image ||
    fanmadeMediaUrl("product-images", product.imagePaths?.[0]);
  useBackAction({
    priority: 100,
    disabled: busy,
    hideButton: true,
    onBack: onClose,
  });
  useEffect(() => {
    dialog.current?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  const valid =
    Number.isInteger(Number(quantity)) &&
    Number(quantity) >= 1 &&
    Number(quantity) <= Math.min(99, product.available) &&
    price.trim() !== "" &&
    Number.isFinite(Number(price)) &&
    Number(price) >= 0 &&
    Math.abs(Number(price) * 100 - Math.round(Number(price) * 100)) < 0.000001;
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="packing-addon-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={styles.heading}>
        <h2 id="packing-addon-title">追加商品給 {customerName}</h2>
        <button
          type="button"
          className="outline"
          disabled={busy}
          aria-label="關閉追加商品"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {/* eslint-disable @next/next/no-img-element */}
      {image && <img className={styles.image} src={image} alt={product.name} />}
      {/* eslint-enable @next/next/no-img-element */}
      <h3>{product.name}</h3>
      <p>
        {product.sku} · 可追加 {product.available} 件
      </p>
      <label>
        追加數量
        <input
          type="number"
          min="1"
          max={Math.min(99, product.available)}
          step="1"
          value={quantity}
          disabled={busy || submitted}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </label>
      <label>
        追加單價
        <input
          type="number"
          min="0"
          max="99999999.99"
          step="0.01"
          value={price}
          disabled={busy || submitted}
          onChange={(e) => setPrice(e.target.value)}
        />
      </label>
      <p>
        追加小計：<strong>{money(Number(quantity) * Number(price))}</strong>
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <div className={styles.actions}>
        <button
          type="button"
          className="outline"
          disabled={busy}
          onClick={onClose}
        >
          取消
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || !valid}
          onClick={() => {
            setSubmitted(true);
            onAdd(Number(quantity), Number(price), requestId);
          }}
        >
          {busy ? "正在預留…" : submitted ? "重試確認追加" : "確認追加並預留"}
        </button>
      </div>
    </dialog>
  );
}
