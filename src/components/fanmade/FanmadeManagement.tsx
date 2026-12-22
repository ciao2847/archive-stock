"use client";
import { ProductSelectionHeader } from "@/components/order-management/ProductSelectionHeader";
import { AvailabilitySwitch } from "@/components/order-management/AvailabilitySwitch";
import {
  OrderLinkHeader,
  OrderLinkSelector,
  OrderLinkAction,
} from "@/components/order-management/OrderLinkHeader";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clipboard,
  ClipboardList,
  ExternalLink,
  Link2,
  ImagePlus,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  X,
  Upload,
} from "lucide-react";
import { getFanmade, manageFanmade } from "@/lib/fanmade/api";
import {
  fanmadeBatchSchema,
  validateFanmadeVideo,
  type FanmadeAction,
} from "@/lib/fanmade/validation";
import type {
  FanmadeManagement as ManagementData,
  FanmadeProduct,
} from "@/lib/fanmade/types";
import { fanmadeMediaUrl } from "@/lib/fanmade/media";
import { uploadFanmadeVideo } from "@/lib/fanmade/upload";
import { createProductImageVariants } from "@/lib/product-images";
import { uploadProductImages } from "@/lib/api/products";
import { validateProductImage } from "@/components/products/product-image-validation";
import { useDirtyBack } from "@/components/navigation/BackNavigation";
import { ProductCatalogRow } from "@/components/order-management/ProductCatalog";
import { LoadingState } from "@/components/ui/LoadingState";
import {
  validateFanmadeBatchDraft,
  type FanmadeBatchFeedback,
} from "@/lib/fanmade/batch-feedback";
import { ClaimProcurementPanel } from "@/components/claims/ClaimProcurementPanel";
import type { Product } from "@/lib/types";

import { FanmadeOrderCard } from "./FanmadeOrderCard";
import { FanmadeLegacyMigration } from "./FanmadeLegacyMigration";
import { FanmadeBatchDialog } from "./FanmadeBatchDialog";
import { FanmadeTextImport } from "./FanmadeTextImport";
import styles from "../../../styles/components/fanmade/Fanmade.module.scss";
import managementStyles from "../../../styles/components/fanmade/FanmadeManagement.module.scss";

const queuedMessage = "影片已排入背景轉檔，完成後才會出現在公開頁。";
type Pending = Extract<FanmadeAction, { action: "batch" }>;
type Row = {
  key: string;
  imageKey: string;
  file?: File;
  preview: string;
  ip: string;
  title: string;
  craft: string;
  paths?: [string, string];
  video?: File;
  videoPath?: string;
  queued?: boolean;
  progress: string;
  error: string;
};
function emptyProduct(): Row {
  const key = crypto.randomUUID();
  return {
    key,
    imageKey: key,
    preview: "",
    ip: "",
    title: "",
    craft: "亮銀龍",
    progress: "",
    error: "",
  };
}
async function eachLimit<T>(
  items: T[],
  work: (item: T, index: number) => Promise<void>,
) {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(2, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        await work(items[index], index);
      }
    }),
  );
}
function readPending(key: string) {
  try {
    const result = fanmadeBatchSchema.safeParse(
      JSON.parse(sessionStorage.getItem(key) || "null"),
    );
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
function persist(key: string, input: Pending | null) {
  try {
    if (input) sessionStorage.setItem(key, JSON.stringify(input));
    else sessionStorage.removeItem(key);
  } catch {
    /* in-memory receipt remains available */
  }
}
const errorText = (cause: unknown) =>
  cause instanceof Error ? cause.message : "操作失敗，請重試";
export function FanmadeManagement({
  inventory = [],
  ownerId,
  onChanged,
}: {
  inventory?: Product[];
  ownerId: string;
  onChanged?: () => Promise<void>;
}) {
  const [data, setData] = useState<ManagementData | null>(null),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [formId, setFormId] = useState<number>();
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [price, setPrice] = useState(""),
    [formTitle, setFormTitle] = useState("飯製海報訂購"),
    [rows, setRows] = useState<Row[]>([]);
  const [textImportOpen, setTextImportOpen] = useState(false);
  const [uploadingImageId, setUploadingImageId] = useState<string | null>(null);
  const [uploadingVideoId, setUploadingVideoId] = useState<string | null>(null);
  const queuedVideo = useRef<string | null>(null);
  const [showBasicSettings, setShowBasicSettings] = useState(true);
  const [batchOpen, setBatchOpen] = useState(false);
  const [draggingImages, setDraggingImages] = useState(false);
  const [batchIssue, setBatchIssue] = useState<FanmadeBatchFeedback | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<"submissions" | "settings">(
    "submissions",
  );
  const [creatingForm, setCreatingForm] = useState(false);
  const [formDraft, setFormDraft] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const storageKey = `archive-fanmade-batch:${ownerId}`;
  const [pending, setPending] = useState<Pending | null>(() =>
    readPending(storageKey),
  );
  const hasDraft = Boolean(
    pending ||
      rows.some(
        (row) =>
          row.file ||
          row.video ||
          row.ip ||
          row.title ||
          row.craft !== "亮銀龍",
      ),
  );
  function openUpload() {
    if (!pending && !rows.length) setRows([emptyProduct()]);
    setMessage("");
    setError("");
    setBatchIssue(null);
    setBatchOpen(true);
  }
  const urls = useRef(new Set<string>()),
    sequence = useRef(0),
    fileInput = useRef<HTMLInputElement>(null);
  const mutationBusy = useRef(false);
  const imageUploads = useRef(new Map<string, Promise<[string, string]>>());
  const selectedForm = data?.forms.find((f) => f.id === formId);
  const isCreatingForm = creatingForm || data?.forms.length === 0;
  const listedProducts =
    data?.products.filter((p) => !selectedForm || p.listed) ?? [];
  const visibleTab = isCreatingForm || !selectedForm ? "settings" : activeTab;
  const selectedTitle =
    formDraft?.id === selectedForm?.id
      ? (formDraft?.title ?? "")
      : (selectedForm?.title ?? "");
  const locked = busy || Boolean(pending);
  const priceChanged =
    price.trim() !== "" && Number(price) !== (data?.price ?? null);
  const titleChanged =
    Boolean(selectedForm) &&
    Boolean(selectedTitle.trim()) &&
    selectedTitle.trim() !== selectedForm?.title;
  const settingsChanged = priceChanged || titleChanged;
  async function saveSettings() {
    if (
      priceChanged &&
      !(await action({ action: "price", price: Number(price) }))
    )
      return;
    if (titleChanged && selectedForm) {
      if (
        !(await action({
          action: "form",
          formId: selectedForm.id,
          title: selectedTitle,
          isOpen: selectedForm.isOpen,
        }))
      )
        return;
      setFormDraft(null);
    }
    setMessage("商品設定已儲存");
  }
  const batchBlockedReason = busy
    ? "正在處理商品，請稍候…"
    : data?.price == null
      ? loading
        ? "正在讀取飯製統一售價，請稍候。"
        : "尚未儲存飯製統一售價，請返回飯製管理設定後再建立。"
      : !pending && !rows[0]?.title.trim()
        ? "請填寫商品名稱。"
        : "";
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const ticket = ++sequence.current;
      setLoading(true);
      try {
        const result = await getFanmade(ownerId, page, query, formId, signal);
        if (ticket === sequence.current && !signal?.aborted) {
          setData(result);
          setPrice(result.price === null ? "" : String(result.price));
          if (!formId && result.forms[0]) setFormId(result.forms[0].id);
        }
      } catch (cause) {
        if (!signal?.aborted && ticket === sequence.current)
          setError(errorText(cause));
      } finally {
        if (ticket === sequence.current) setLoading(false);
      }
    },
    [ownerId, page, query, formId],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    const current = urls.current;
    return () => current.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  // While a video is queued or converting, re-check so the tile switches to
  // the first frame (done) or 失敗 without pressing 重新載入.
  const videoConverting = Boolean(
    data?.products.some(
      (product) =>
        product.videoStatus === "pending" ||
        product.videoStatus === "processing",
    ),
  );
  useEffect(() => {
    if (!videoConverting || busy || loading) return;
    // Refresh only media fields. A background refresh must not reset unsaved
    // prices or disable controls while the user is editing another product.
    const controller = new AbortController();
    let timer: number;
    async function refreshVideos() {
      try {
        const result = await getFanmade(
          ownerId,
          page,
          query,
          formId,
          AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        );
        if (controller.signal.aborted || mutationBusy.current) return;
        const fresh = new Map(
          result.products.map((product) => [product.id, product]),
        );
        setData(
          (current) =>
            current && {
              ...current,
              products: current.products.map((product) => {
                const next = fresh.get(product.id);
                if (!next || next.updatedAt !== product.updatedAt)
                  return product;
                return {
                  ...product,
                  videoStatus: next.videoStatus,
                  videoPath: next.videoPath,
                  videoError: next.videoError,
                };
              }),
            },
        );
        const uploaded = queuedVideo.current && fresh.get(queuedVideo.current);
        if (
          uploaded &&
          (uploaded.videoStatus === "ready" ||
            uploaded.videoStatus === "failed")
        ) {
          queuedVideo.current = null;
          setMessage((previous) =>
            previous === queuedMessage
              ? uploaded.videoStatus === "ready"
                ? "實拍影片已完成轉檔。"
                : "影片轉檔失敗，請查看商品並重試。"
              : previous,
          );
        }
      } catch {
        // A temporary connection failure should not stop future checks.
      } finally {
        if (!controller.signal.aborted)
          timer = window.setTimeout(refreshVideos, 10000);
      }
    }
    timer = window.setTimeout(refreshVideos, 10000);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [videoConverting, busy, loading, ownerId, page, query, formId]);
  const { markChanged } = useDirtyBack({
    onBack: () => {},
    enabled: false,
    dirty: hasDraft,
    busy,
  });
  useEffect(() => {
    if (!hasDraft) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasDraft]);
  function change(key: string, values: Partial<Row>) {
    if (
      batchIssue?.rowKey === key &&
      batchIssue.field &&
      batchIssue.field in values
    ) {
      setBatchIssue(null);
      setError("");
    }
    setRows((old) =>
      old.map((row) => (row.key === key ? { ...row, ...values } : row)),
    );
  }
  async function action(input: FanmadeAction, success = "設定已儲存") {
    if (mutationBusy.current) return;
    mutationBusy.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await manageFanmade(ownerId, input);
      if (result.formId) setFormId(result.formId);
      await load();
      await onChanged?.();
      setMessage(success);
      return true;
    } catch (cause) {
      setError(errorText(cause));
      return false;
    } finally {
      setBusy(false);
      mutationBusy.current = false;
    }
  }
  function focusBatchIssue() {
    if (!batchIssue?.rowKey) return;
    const element = document.getElementById(
      `fanmade-batch-row-${batchIssue.rowKey}`,
    );
    if (!element) return;
    const input =
      element.querySelector<HTMLInputElement>(
        `[data-fanmade-field="${batchIssue.field}"]`,
      ) || element.querySelector("input");
    input?.focus({ preventScroll: true });
    (input || element).scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function selectImage(files: FileList | null) {
    if (!files?.length || locked || !rows.length) return;
    const file = files[0];
    if (fileInput.current) fileInput.current.value = "";
    const invalid =
      files.length > 1
        ? "每次只能新增一件飯製商品，請選擇一張圖片。"
        : validateProductImage(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    const row = rows[0];
    releaseImage(row);
    const preview = URL.createObjectURL(file);
    urls.current.add(preview);
    change(row.key, {
      file,
      preview,
      paths: undefined,
      title: row.title.trim() ? row.title : file.name.replace(/\.[^.]+$/, ""),
      progress: "待上傳",
      error: "",
    });
    setError("");
    setMessage("");
  }
  function releaseImage(row: Row) {
    if (row.preview) {
      URL.revokeObjectURL(row.preview);
      urls.current.delete(row.preview);
    }
    imageUploads.current.delete(row.imageKey);
  }
  function removeRow(row: Row) {
    if (locked) return;
    releaseImage(row);
    setRows([emptyProduct()]);
    setBatchIssue(null);
    setError("");
  }
  async function createBatch() {
    if (mutationBusy.current) return;
    if (!data || data.price === null) {
      setError("請先儲存飯製統一價格");
      return;
    }
    if (!pending) {
      const feedback = validateFanmadeBatchDraft(rows);
      if (feedback) {
        setBatchIssue(feedback);
        setError(feedback.message);
        return;
      }
    }
    setBatchIssue(null);
    mutationBusy.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    let input = pending;
    try {
      if (!input) {
        let failed = false;
        await eachLimit(rows, async (row) => {
          const file = row.file;
          if (row.paths || !file) return;
          change(row.key, { progress: "圖片壓縮／上傳中", error: "" });
          try {
            let upload = imageUploads.current.get(row.imageKey);
            if (!upload) {
              upload = (async () => {
                const image = await createProductImageVariants(file);
                const uploaded = await uploadProductImages(
                  image.main,
                  image.thumbnail,
                );
                return uploaded.paths as [string, string];
              })();
              imageUploads.current.set(row.imageKey, upload);
              void upload.catch(() =>
                imageUploads.current.delete(row.imageKey),
              );
            }
            row.paths = await upload;
            change(row.key, { paths: row.paths, progress: "圖片已上傳" });
          } catch (cause) {
            failed = true;
            change(row.key, {
              error: errorText(cause),
              progress: "圖片上傳失敗",
            });
          }
        });
        if (failed)
          throw new Error("部分圖片上傳失敗，請重試；已成功的圖片會沿用");
        input = fanmadeBatchSchema.parse({
          action: "batch",
          requestId: crypto.randomUUID(),
          items: rows.map((r) => ({
            ip: r.ip,
            title: r.title,
            craft: r.craft,
            imagePaths: r.paths ?? [],
          })),
        });
        setPending(input);
        persist(storageKey, input);
      }
      const result = await manageFanmade(ownerId, input);
      const ids = result.productIds;
      if (!ids || ids.length !== input.items.length)
        throw new Error("上架結果待確認，請重試");
      if (formId)
        await manageFanmade(ownerId, {
          action: "publish",
          formId,
          productIds: ids,
        });
      let videoFailed = false;
      await eachLimit(rows, async (row, index) => {
        if (!row.video || row.queued) return;
        try {
          change(row.key, { progress: "影片上傳中", error: "" });
          const path =
            row.videoPath ??
            (await uploadFanmadeVideo(ownerId, row.video, (percent) =>
              change(row.key, { progress: `影片上傳 ${percent}%` }),
            ));
          row.videoPath = path;
          change(row.key, { videoPath: path });
          const updatedAt = result.versions?.[ids[index]];
          if (!updatedAt) throw new Error("商品已建立，請在商品清單補上影片");
          await manageFanmade(ownerId, {
            action: "video",
            productId: ids[index],
            updatedAt,
            sourcePath: path,
          });
          row.queued = true;
          change(row.key, { queued: true, progress: "影片已排入背景轉檔" });
        } catch (cause) {
          videoFailed = true;
          change(row.key, { error: errorText(cause), progress: "影片待重試" });
        }
      });
      await load();
      await onChanged?.();
      if (videoFailed)
        throw new Error("商品已建立，部分影片尚未完成；可重試上架");
      persist(storageKey, null);
      setPending(null);
      rows.forEach((r) => {
        URL.revokeObjectURL(r.preview);
        urls.current.delete(r.preview);
      });
      setRows([]);
      setPage(1);
      setQuery("");

      setBatchOpen(false);
      imageUploads.current.clear();
      setMessage(
        `已建立 ${ids.length} 件獨立飯製商品${formId ? "並加入所選訂購頁" : ""}${rows.some((r) => r.video) ? "，影片轉檔完成後即可預覽。" : "。"}`,
      );
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
      mutationBusy.current = false;
    }
  }
  async function uploadImage(product: FanmadeProduct, file: File) {
    const invalid = validateProductImage(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (mutationBusy.current) return;
    mutationBusy.current = true;
    setBusy(true);
    setUploadingImageId(product.id);
    setError("");
    setMessage("商品圖片壓縮／上傳中…");
    try {
      const image = await createProductImageVariants(file);
      const uploaded = await uploadProductImages(image.main, image.thumbnail);
      await manageFanmade(ownerId, {
        action: "image",
        productId: product.id,
        updatedAt: product.updatedAt,
        imagePaths: uploaded.paths as [string, string],
      });
      await load();
      await onChanged?.();
      setMessage("商品圖片已更新");
    } catch (cause) {
      setMessage("");
      setError(errorText(cause));
    } finally {
      mutationBusy.current = false;
      setUploadingImageId(null);
      setBusy(false);
    }
  }
  async function uploadExisting(product: FanmadeProduct, file: File) {
    const invalid = validateFanmadeVideo(file);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (mutationBusy.current) return;
    mutationBusy.current = true;
    setBusy(true);
    setUploadingVideoId(product.id);
    setError("");
    try {
      const sourcePath = await uploadFanmadeVideo(ownerId, file, (percent) =>
        setMessage(`實拍影片上傳 ${percent}%`),
      );
      await manageFanmade(ownerId, {
        action: "video",
        productId: product.id,
        updatedAt: product.updatedAt,
        sourcePath,
      });
      queuedVideo.current = product.id;
      setMessage(queuedMessage);
      await load();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setUploadingVideoId(null);
      mutationBusy.current = false;
      setBusy(false);
    }
  }
  if (!data) {
    if (loading) return <LoadingState text="正在讀取飯製資料…" />;
    return (
      <section className={styles.box}>
        <p className={styles.error} role="alert">
          {error || "無法讀取飯製資料"}
        </p>
        <button type="button" className="outline" onClick={() => void load()}>
          <RefreshCw size={15} />
          重新讀取
        </button>
      </section>
    );
  }
  return (
    <div className={styles.panel} onChangeCapture={markChanged}>
      {error && !batchOpen && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {message && !batchOpen && (
        <p className={styles.notice} role="status">
          {message}
        </p>
      )}
      <OrderLinkHeader
        title="飯製訂購連結"
        eyebrow="多個 IP，一份飯製訂購連結"
        selector={
          <OrderLinkSelector
            aria-label="飯製訂購表單"
            title="切換飯製訂購連結"
            value={isCreatingForm ? "new" : (formId ?? "")}
            disabled={busy || loading || isCreatingForm || !data?.forms.length}
            onChange={(event) => {
              setFormId(Number(event.target.value) || undefined);

              setFormDraft(null);
            }}
          >
            {!selectedForm && !isCreatingForm && (
              <option value="">尚未建立飯製表單</option>
            )}
            {isCreatingForm && (
              <option value="new">新增飯製表單（尚未發佈）</option>
            )}
            {data?.forms.map((form) => (
              <option key={form.id} value={form.id}>
                {form.title} · {form.isOpen ? "接單中" : "已暫停"}
              </option>
            ))}
          </OrderLinkSelector>
        }
      >
        {isCreatingForm ? (
          !!data?.forms.length && (
            <OrderLinkAction
              disabled={busy}
              onClick={() => setCreatingForm(false)}
            >
              <X size={16} />
              取消新增
            </OrderLinkAction>
          )
        ) : (
          <OrderLinkAction
            variant="primary"
            disabled={busy || loading}
            onClick={() => {
              setCreatingForm(true);
              setActiveTab("settings");
              setError("");
              setMessage("");
            }}
          >
            <Plus size={16} />
            新增飯製表單
          </OrderLinkAction>
        )}
      </OrderLinkHeader>

      <div className={managementStyles.navigation}>
        <div
          className={managementStyles.tabs}
          role="tablist"
          aria-label="飯製管理分頁"
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
              return;
            const tabs = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                '[role="tab"]:not(:disabled)',
              ),
            );
            const current = tabs.indexOf(event.target as HTMLButtonElement);
            if (current < 0 || !tabs.length) return;
            event.preventDefault();
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? tabs.length - 1
                  : (current +
                      (event.key === "ArrowRight" ? 1 : -1) +
                      tabs.length) %
                    tabs.length;
            tabs[next].focus();
            tabs[next].click();
          }}
        >
          <button
            type="button"
            role="tab"
            id="fanmade-procurement-tab"
            aria-selected={visibleTab === "submissions"}
            tabIndex={visibleTab === "submissions" ? 0 : -1}
            aria-controls="fanmade-procurement-panel"
            className={
              visibleTab === "submissions"
                ? managementStyles.activeTab
                : undefined
            }
            disabled={!selectedForm || isCreatingForm}
            onClick={() => setActiveTab("submissions")}
          >
            <ClipboardList size={17} aria-hidden="true" />
            採購統計
          </button>
          <button
            type="button"
            role="tab"
            id="fanmade-settings-tab"
            aria-selected={visibleTab === "settings"}
            tabIndex={visibleTab === "settings" ? 0 : -1}
            aria-controls="fanmade-settings-panel"
            className={
              visibleTab === "settings" ? managementStyles.activeTab : undefined
            }
            onClick={() => setActiveTab("settings")}
          >
            <Settings2 size={17} aria-hidden="true" />
            表單與商品設定
          </button>
        </div>
        {selectedForm && !isCreatingForm && (
          <span className={managementStyles.formStatus}>
            表單狀態：
            <b className={selectedForm.isOpen ? "text-success" : undefined}>
              {selectedForm.isOpen ? " 開放接單中" : " 已停止接單"}
            </b>
          </span>
        )}
      </div>
      {selectedForm && !isCreatingForm && (
        <section
          className={managementStyles.formSummary}
          aria-label="飯製表單快捷操作"
        >
          <div>
            <span className="eyebrow">
              {visibleTab === "submissions"
                ? "本批商品統計與結單"
                : "訂購頁專用商品設定"}
            </span>
            <h2>{selectedForm.title}</h2>
            <p>
              {data?.price == null
                ? "尚未設定統一售價"
                : `統一售價 NT$ ${data.price.toLocaleString("zh-TW")}`}{" "}
              · 圖片與實拍影片
            </p>
          </div>
          <div className={managementStyles.summaryActions}>
            <button
              type="button"
              className="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(
                    `${window.location.origin}/fanmade/${selectedForm.token}`,
                  )
                  .then(() => setMessage("已複製飯製訂購連結"))
                  .catch(() =>
                    window.prompt(
                      "複製訂購連結",
                      `${window.location.origin}/fanmade/${selectedForm.token}`,
                    ),
                  )
              }
            >
              <Clipboard size={15} />
              複製連結
            </button>
            <a
              className="outline"
              href={`/fanmade/${selectedForm.token}`}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={15} />
              預覽訂購頁
            </a>
            <button
              type="button"
              className="outline"
              disabled={busy || loading}
              onClick={() => void load()}
            >
              <RefreshCw size={15} />
              重新載入
            </button>
          </div>
        </section>
      )}
      <div
        id="fanmade-procurement-panel"
        role="tabpanel"
        aria-labelledby="fanmade-procurement-tab"
        hidden={visibleTab !== "submissions"}
      >
        {selectedForm && (
          <ClaimProcurementPanel
            key={`${ownerId}:${selectedForm.id}`}
            ownerId={ownerId}
            formId={selectedForm.id}
            formTitle={selectedForm.title}
            showProductTotals
            catalog={(data?.products ?? []).map((product) => ({
              dbId: product.id,
              id: product.sku,
              image:
                fanmadeMediaUrl("product-images", product.imagePaths[0]) || "",
              thumbnail:
                fanmadeMediaUrl("product-images", product.imagePaths[0]) || "",
            }))}
            onClosed={async () => {
              await load();
            }}
          />
        )}
      </div>
      <div
        id="fanmade-settings-panel"
        role="tabpanel"
        aria-labelledby="fanmade-settings-tab"
        hidden={visibleTab !== "settings"}
        className="lg:pb-28"
      >
        <div className={styles.panel}>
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
                    買家進入訂購頁看到的標題、統一售價與接單狀態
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
                    {isCreatingForm ? "新表單名稱" : "表單名稱"}{" "}
                    <span className="text-danger">*</span>
                  </span>
                  <input
                    aria-label={isCreatingForm ? "新表單名稱" : "表單名稱"}
                    className="min-h-11 w-full rounded-[8px] border border-line px-3 text-[16px] sm:text-[14px]"
                    maxLength={120}
                    disabled={busy}
                    placeholder="例：飯製海報訂購"
                    value={isCreatingForm ? formTitle : selectedTitle}
                    onChange={(event) =>
                      isCreatingForm
                        ? setFormTitle(event.target.value)
                        : selectedForm &&
                          setFormDraft({
                            id: selectedForm.id,
                            title: event.target.value,
                          })
                    }
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-semibold text-dark">
                    統一售價（NT$） <span className="text-danger">*</span>
                  </span>
                  <input
                    aria-label="飯製統一售價"
                    className="min-h-11 w-full min-w-0 rounded-[8px] border border-line px-3 text-[16px] sm:text-[13px]"
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                    disabled={busy}
                  />
                  <small className="mt-1 block text-[11px] text-muted">
                    所有飯製商品使用相同價格，已成立訂單保留原成交價。
                  </small>
                </label>
                {selectedForm && !isCreatingForm ? (
                  <AvailabilitySwitch
                    label="接受消費者訂購"
                    enabled={selectedForm.isOpen}
                    busy={busy}
                    enabledText="接收中"
                    disabledText="已暫停"
                    onToggle={() => {
                      if (
                        selectedForm.isOpen &&
                        !window.confirm(
                          "確定暫停這份飯製表單？已成立訂單不受影響。",
                        )
                      )
                        return;
                      void action({
                        action: "form",
                        formId: selectedForm.id,
                        title: selectedForm.title,
                        isOpen: !selectedForm.isOpen,
                      });
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap items-end gap-2">
                    <button
                      type="button"
                      className="outline min-h-11"
                      disabled={busy || !priceChanged}
                      onClick={() =>
                        void action({ action: "price", price: Number(price) })
                      }
                    >
                      儲存統一價格
                    </button>
                    <button
                      type="button"
                      className="primary min-h-11"
                      disabled={
                        busy || !formTitle.trim() || data?.price == null
                      }
                      onClick={async () => {
                        if (
                          await action({
                            action: "create_form",
                            title: formTitle,
                          })
                        )
                          setCreatingForm(false);
                      }}
                    >
                      <Plus size={15} />
                      建立飯製表單
                    </button>
                    {data?.price == null && (
                      <p className="mb-0 w-full text-[12px] text-muted">
                        請先儲存統一售價，再建立表單。
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="min-w-0 rounded-[8px] border border-line bg-white p-4 shadow-sm md:p-6">
            <ProductSelectionHeader
              title="飯製訂購商品"
              heading="h2"
              count={listedProducts.length}
              onTextBatch={() => {
                setMessage("");
                setError("");
                setTextImportOpen(true);
              }}
              onCreate={openUpload}
              createLabel="新增飯製商品"
              batchDisabled={busy || (isCreatingForm && Boolean(selectedForm))}
              onClear={
                formId && !isCreatingForm
                  ? () => {
                      const ids = listedProducts
                        .filter((p) => p.active)
                        .map((p) => p.id);
                      if (!ids.length) return;
                      if (ids.length > 100) {
                        setError("單次最多移出 100 項，請先搜尋縮小範圍。");
                        return;
                      }
                      if (
                        window.confirm(
                          `確定從「${selectedForm?.title}」移出本頁 ${ids.length} 項開放訂購的商品？已暫停商品與既有訂單會保留。`,
                        )
                      )
                        void action({
                          action: "publish",
                          formId,
                          productIds: ids,
                          remove: true,
                        });
                    }
                  : undefined
              }
              clearDisabled={
                busy || loading || !listedProducts.some((p) => p.active)
              }
            />
            {(query || page > 1 || (data?.total ?? 0) > 24) && (
              <p className="text-[12px] text-muted">
                顯示下方商品清單第 {page} 頁{query ? `符合「${query}」` : ""}
                的商品，清空僅適用於本頁。
              </p>
            )}
            <div className="mt-3 space-y-2 md:mt-4 md:space-y-3">
              {listedProducts.map((p) => (
                <FanmadeOrderCard
                  key={`${formId}-${p.id}-${p.title}-${p.maxQuantity}`}
                  product={p}
                  price={data?.price ?? null}
                  formId={isCreatingForm ? undefined : formId}
                  busy={busy || loading || (isCreatingForm && !!selectedForm)}
                  onAction={action}
                  onVideo={(file) => uploadExisting(p, file)}
                  onImage={(file) => uploadImage(p, file)}
                  imageBusy={uploadingImageId === p.id}
                  videoBusy={uploadingVideoId === p.id}
                  onError={setError}
                />
              ))}
              {!loading && !listedProducts.length && (
                <p className="py-5 text-center text-[13px] text-muted">
                  本頁尚無訂購商品，可新增商品或從下方帶入既有資料。
                </p>
              )}
            </div>
            {pending ? (
              <p className={styles.notice}>
                有 {pending.items.length}{" "}
                件商品等待確認，可開啟「新增飯製商品」重試。
              </p>
            ) : hasDraft ? (
              <p className={styles.notice}>
                已保留「新增飯製商品」草稿，可重新開啟繼續編輯。
              </p>
            ) : null}
            {isCreatingForm && selectedForm && (
              <p className={styles.notice}>
                請先完成或取消新增表單，再將商品加入表單。
              </p>
            )}
            {loading && <p role="status">正在讀取飯製商品…</p>}
            {(page > 1 || data.total > 24) && (
              <div className={styles.toolbar}>
                <button
                  className="outline"
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    setPage(page - 1);
                  }}
                >
                  上一頁
                </button>
                <span>
                  第 {page} 頁 · 共 {data?.total ?? 0} 件商品
                </span>
                <button
                  className="outline"
                  disabled={loading || page * 24 >= (data?.total ?? 0)}
                  onClick={() => {
                    setPage(page + 1);
                  }}
                >
                  下一頁
                </button>
              </div>
            )}
          </section>

          <FanmadeLegacyMigration
            products={data.legacy}
            inventory={inventory}
            catalog={data.products}
            price={data.price}
            busy={busy || loading}
            onSearch={(value) => {
              setQuery(value);
              setPage(1);
            }}
            onPublish={
              formId && !isCreatingForm
                ? (ids) =>
                    void action({
                      action: "publish",
                      formId,
                      productIds: ids,
                    })
                : undefined
            }
            renderProduct={(product) => (
              <AdminProduct
                key={product.id}
                product={product}
                formId={isCreatingForm ? undefined : formId}
                busy={busy || loading}
                onAction={action}
              />
            )}
            onMigrate={(productId, craft) =>
              void action(
                { action: "migrate", productId, craft },
                "已轉入飯製管理，可加入訂購並上傳影片。",
              )
            }
          />
        </div>
        {selectedForm && !isCreatingForm && (
          <div className="claim-fixed-actions mt-4 rounded-[8px] border border-line bg-white lg:mt-0 lg:rounded-none lg:border-x-0 lg:border-b-0 lg:bg-white/95 lg:backdrop-blur-md">
            <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-9">
              <span className="text-[13px] font-semibold text-dark">
                已設定 {listedProducts.length} 項公開商品
              </span>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <a
                  className="outline min-h-10 flex-1 justify-center text-[13px] no-underline sm:flex-none"
                  href={`/fanmade/${selectedForm.token}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} />
                  預覽前台
                </a>
                <button
                  type="button"
                  className="primary min-h-10 flex-1 justify-center sm:min-w-[150px] sm:flex-none"
                  disabled={busy || !settingsChanged}
                  title={settingsChanged ? undefined : "目前沒有未儲存的設定"}
                  onClick={() => void saveSettings()}
                >
                  <Send size={17} />
                  {busy ? "儲存中…" : "儲存商品設定"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <datalist id="fanmade-crafts">
        <option value="亮銀龍" />
        <option value="水波紋" />
        <option value="雷射" />
        <option value="燙金" />
        <option value="霧面" />
      </datalist>
      {textImportOpen && (
        <FanmadeTextImport
          ownerId={ownerId}
          price={data.price}
          formTitle={
            formId && !isCreatingForm ? selectedForm?.title : undefined
          }
          onClose={() => setTextImportOpen(false)}
          onCreated={async (ids) => {
            if (formId && !isCreatingForm)
              await manageFanmade(ownerId, {
                action: "publish",
                formId,
                productIds: ids,
              });
            setPage(1);
            setQuery("");
            await load();
            await onChanged?.();
            setMessage(
              `已建立 ${ids.length} 件飯製商品${formId && !isCreatingForm ? "並加入所選訂購頁" : ""}。圖片與實拍影片皆為選填，可在商品清單補上。`,
            );
          }}
        />
      )}
      <FanmadeBatchDialog
        title="新增飯製商品"
        open={batchOpen}
        busy={busy}
        onClose={() => setBatchOpen(false)}
        status={
          <>
            {error && (
              <p id="fanmade-batch-error" role="alert" data-state="error">
                {error}
              </p>
            )}
            <p
              id="fanmade-batch-help"
              role="status"
              data-state={
                busy ? "busy" : batchBlockedReason ? "blocked" : "ready"
              }
            >
              {batchBlockedReason ||
                (error
                  ? pending
                    ? "上次結果尚未確認，重試不會重複建立商品。"
                    : "請修正上方提示的資料，再建立商品。"
                  : pending
                    ? "已保留上架資料，重試不會重複建立商品。"
                    : `已預覽 ${rows.length} 件商品，請核對明細後建立。`)}
            </p>
            {!busy && !pending && data?.price == null && (
              <button
                type="button"
                className="outline"
                onClick={() => {
                  setBatchOpen(false);
                  setActiveTab("settings");
                  setMessage(
                    "圖片與影片草稿已保留，請先儲存飯製統一售價，再開啟上架視窗繼續。",
                  );
                }}
              >
                前往設定統一售價
              </button>
            )}
            {!busy && error && batchIssue?.rowKey && (
              <button
                type="button"
                className="outline"
                onClick={focusBatchIssue}
              >
                查看問題欄位
              </button>
            )}
          </>
        }
        footer={
          <button
            className="primary"
            aria-describedby={
              error
                ? "fanmade-batch-error fanmade-batch-help"
                : "fanmade-batch-help"
            }
            disabled={Boolean(batchBlockedReason)}
            onClick={() => void createBatch()}
          >
            <Upload size={16} />
            {busy ? "處理中…" : pending ? "重試上架" : "上架飯製商品"}
          </button>
        }
      >
        {batchOpen && error && <p className={styles.error}>{error}</p>}
        {batchOpen && message && (
          <p className={styles.notice} role="status">
            {message}
          </p>
        )}
        <p className={styles.notice}>
          {data?.price == null
            ? "請先在飯製管理主頁儲存統一價格，再建立商品。"
            : `飯製統一售價 NT$ ${data.price.toLocaleString("zh-TW")}，開放預購。`}
          {selectedForm
            ? ` 商品會加入「${selectedForm.title}」。`
            : " 商品建立後，可再選擇加入表單。"}
        </p>
        {!pending && (
          <div
            className={`${styles.imageDropZone} ${draggingImages ? styles.imageDragOver : ""}`}
            role="group"
            aria-label="海報選圖"
            aria-disabled={locked}
            onDragOver={(event) => {
              event.preventDefault();
              if (!locked) setDraggingImages(true);
            }}
            onDragLeave={(event) => {
              if (
                !(event.relatedTarget instanceof Node) ||
                !event.currentTarget.contains(event.relatedTarget)
              )
                setDraggingImages(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDraggingImages(false);
              selectImage(event.dataTransfer.files);
            }}
          >
            <div>
              <b>海報圖片與實拍影片皆為選填，可上架後再補上。</b>
            </div>
            <button
              className="primary"
              type="button"
              disabled={locked}
              onClick={() => fileInput.current?.click()}
            >
              <ImagePlus size={16} />
              {rows[0]?.file ? "更換海報圖片" : "選擇海報圖片"}
            </button>
            {rows[0]?.file && (
              <button
                className="outline"
                type="button"
                disabled={locked}
                onClick={() => {
                  const row = rows[0];
                  releaseImage(row);
                  change(row.key, {
                    file: undefined,
                    preview: "",
                    paths: undefined,
                    progress: "",
                    error: "",
                  });
                  setError("");
                }}
              >
                移除圖片
              </button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="上傳飯製圖片"
              disabled={locked}
              onChange={(e) => selectImage(e.target.files)}
              hidden
            />
          </div>
        )}
        {pending && (
          <p className={styles.notice}>
            上架資料已送出或待確認，重試會沿用原上架資料，不重複建檔。若重新整理後影片尚未補齊，可在商品清單另外上傳。
          </p>
        )}
        {rows.map((row) => (
          <div
            className={styles.batchRow}
            id={`fanmade-batch-row-${row.key}`}
            key={row.key}
            role="group"
            aria-label={`${row.title}｜${row.craft}上架資料`}
          >
            <div>
              {row.preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={row.preview} alt={`${row.title}上架預覽`} />
              ) : (
                <span className="text-[12px] text-muted">未選圖片</span>
              )}
            </div>
            <div className={styles.batchMeta}>
              <fieldset className={styles.fields} disabled={locked}>
                <label>
                  IP
                  <input
                    data-fanmade-field="ip"
                    aria-invalid={
                      batchIssue?.rowKey === row.key &&
                      batchIssue.field === "ip"
                    }
                    value={row.ip}
                    onChange={(e) => change(row.key, { ip: e.target.value })}
                    maxLength={200}
                  />
                </label>
                <label>
                  商品名稱
                  <input
                    data-fanmade-field="title"
                    aria-invalid={
                      batchIssue?.rowKey === row.key &&
                      batchIssue.field === "title"
                    }
                    value={row.title}
                    onChange={(e) => change(row.key, { title: e.target.value })}
                    maxLength={200}
                  />
                </label>
                <label>
                  工藝
                  <input
                    data-fanmade-field="craft"
                    aria-invalid={
                      batchIssue?.rowKey === row.key &&
                      batchIssue.field === "craft"
                    }
                    value={row.craft}
                    list="fanmade-crafts"
                    onChange={(e) => change(row.key, { craft: e.target.value })}
                    maxLength={100}
                  />
                </label>
                <label>
                  {row.craft || "本工藝"}實拍影片（選填，最多100MB）
                  <input
                    type="file"
                    id={"video-" + row.key}
                    accept="video/mp4,video/quicktime,video/webm"
                    aria-label={`${row.title} ${row.craft}實拍影片`}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const invalid = validateFanmadeVideo(file);
                        if (invalid) {
                          e.target.value = "";
                          setError(invalid);
                        } else {
                          setError("");
                          change(row.key, {
                            video: file,
                            videoPath: undefined,
                            queued: false,
                          });
                        }
                      }
                    }}
                  />
                </label>
                {row.video && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => {
                      const input = document.getElementById(
                        "video-" + row.key,
                      ) as HTMLInputElement;
                      if (input) input.value = "";
                      change(row.key, {
                        video: undefined,
                        videoPath: undefined,
                        queued: false,
                      });
                      setError("");
                    }}
                  >
                    移除影片
                  </button>
                )}
                <button
                  className="outline"
                  type="button"
                  onClick={() => removeRow(row)}
                >
                  移除商品草稿
                </button>
              </fieldset>
              <small>
                {row.progress}
                {row.video ? ` · ${row.video.name}` : ""}
              </small>
              {row.error && (
                <p role="alert" className={styles.error}>
                  {row.error}
                </p>
              )}
            </div>
          </div>
        ))}
      </FanmadeBatchDialog>
    </div>
  );
}
function AdminProduct({
  formId,
  product,
  busy,
  onAction,
}: {
  formId?: number;
  product: FanmadeProduct;
  busy: boolean;
  onAction: (input: FanmadeAction) => Promise<boolean | undefined>;
}) {
  const [title, setTitle] = useState(product.title),
    [craft, setCraft] = useState(product.craft);
  useEffect(() => {
    setTitle(product.title);
    setCraft(product.craft);
  }, [product.title, product.craft]);
  const changed =
    title.trim() !== product.title || craft.trim() !== product.craft;
  return (
    <ProductCatalogRow selected={product.listed} expandable>
      <article
        className="grid min-w-0 gap-2 p-3 text-[13px]"
        aria-label={product.title + " " + product.craft + "商品資料"}
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="size-11 shrink-0 rounded-[8px] border border-line bg-light object-cover"
            src={fanmadeMediaUrl(
              "product-images",
              product.imagePaths[1] || product.imagePaths[0],
            )}
            alt=""
          />
          <div className="min-w-0 flex-1 basis-36">
            <b className="block truncate">
              {product.title}｜{product.craft}
            </b>
            <small className="block truncate text-muted">
              {[product.sku, product.ip, `工藝 ${product.craft}`].join(" · ")}
              {product.active ? "" : " · 已暫停"}
            </small>
          </div>
          {formId && (
            <button
              type="button"
              className="outline"
              disabled={busy || !product.active}
              onClick={() =>
                void onAction({
                  action: "publish",
                  formId,
                  productIds: [product.id],
                  remove: product.listed,
                })
              }
            >
              {product.listed ? "移出訂購" : "加入訂購"}
            </button>
          )}
        </div>
        <details>
          <summary>編輯商品名稱與工藝</summary>
          <fieldset className={styles.fields} disabled={busy}>
            <label>
              商品名稱
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
              />
            </label>
            <label>
              工藝
              <input
                value={craft}
                list="fanmade-crafts"
                onChange={(e) => setCraft(e.target.value)}
                maxLength={100}
              />
            </label>
            <button
              type="button"
              className="outline"
              disabled={!changed || !title.trim() || !craft.trim()}
              onClick={() =>
                void onAction({
                  action: "edit",
                  productId: product.id,
                  updatedAt: product.updatedAt,
                  title,
                  craft,
                })
              }
            >
              儲存商品資料
            </button>
          </fieldset>
          <div className={styles.toolbar}>
            <button
              className="outline"
              disabled={busy}
              onClick={() => {
                if (
                  product.active &&
                  !window.confirm("確定暫停此商品訂購？已成立訂單不受影響。")
                )
                  return;
                void onAction({
                  action: "active",
                  productId: product.id,
                  updatedAt: product.updatedAt,
                  active: !product.active,
                });
              }}
            >
              {product.active ? "暫停商品" : "重新開放"}
            </button>
          </div>
        </details>
      </article>
    </ProductCatalogRow>
  );
}
