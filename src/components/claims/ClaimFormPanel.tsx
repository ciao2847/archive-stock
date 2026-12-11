"use client";

import { useDeadlineClock } from "@/hooks/useDeadlineClock";
import {
  hasClaimFormDeadlinePassed,
  isClaimFormAcceptingOrders,
} from "@/lib/claim-form-availability";
import { getOrderSourceFilter } from "@/lib/order-source";
import {
  filterClaimOrders,
  filterClaimProductOrders,
} from "@/lib/order-search";
import type { CustomerListEntry } from "@/components/order-management/CustomerList";

import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { TypedDeleteDialog } from "@/components/ui/TypedDeleteDialog";
import { Spinner } from "@/components/ui/Spinner";

import { LoadingState } from "@/components/ui/LoadingState";

import { RefreshButton } from "@/components/ui/RefreshButton";

import {
  useDirtyBack,
  useNavigationState,
} from "@/components/navigation/BackNavigation";
import { useSearchParams } from "next/navigation";
import {
  backDashboardPath,
  pushDashboardPath,
} from "@/lib/dashboard-navigation";
import { SearchField } from "@/components/ui/SearchField";
import styles from "../../../styles/components/claims/ClaimFormPanel.module.scss";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ClipboardList,
  ExternalLink,
  Link2,
  Palette,
  Plus,
  Send,
  Settings2,
  Trash2,
  X,
} from "lucide-react";

import {
  deleteClaimForm,
  deleteClaimSubmissionPayment,
  deleteClaimSubmission,
  fetchAllClaimSubmissions,
  fetchClaimFormManagement,
  recordClaimSubmissionPayment,
  removeClaimFormBanner,
  saveClaimForm,
  uploadClaimFormBanner,
} from "@/lib/api/claims";
import {
  deleteBundleClaimOrder,
  performBundleClaimAction,
} from "@/lib/api/bundle-claims";
import { createClaimFormBannerImage } from "@/lib/claim-form-assets";
import {
  DEFAULT_CLAIM_FORM_BANNER_POSITION,
  getDefaultClaimFormTheme,
  type ClaimFormBannerPosition,
  type ClaimFormTheme,
} from "@/lib/claim-form-theme";
import { type ClaimFormManagement, type ClaimSubmission } from "@/lib/claims";
import type { Order, Product } from "@/lib/types";
import { FulfillmentActions } from "@/components/orders/FulfillmentActions";
import { ClaimCustomersView } from "./ClaimCustomersView";
import { ClaimFormAppearanceSettings } from "./ClaimFormAppearanceSettings";
import {
  ClaimProductSettings,
  defaultProductDraft,
  type ProductDraft,
} from "./ClaimProductSettings";
import { ClaimSubmissionsView } from "./ClaimSubmissionsView";

function toLocalDateTimeInput(iso?: string) {
  if (!iso) return "";
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export type ClaimTab = "submissions" | "checkout" | "settings" | "appearance";

export function ClaimFormPanel({
  ownerId,
  inventoryName,
  products,
  orders,
  onReloadProducts,
  initialTab = "submissions",
  reconciliationOnly = false,
  managementSubmissions,
  managementEntries = [],
  managementQuery = "",
  onManagementReload,
  onPackOrder,
}: {
  ownerId: string;
  inventoryName: string;
  products: Product[];
  orders: Order[];
  onReloadProducts?: () => Promise<void>;
  initialTab?: ClaimTab;
  reconciliationOnly?: boolean;
  managementSubmissions?: ClaimSubmission[];
  managementEntries?: CustomerListEntry[];
  managementQuery?: string;
  onManagementReload?: () => Promise<void>;
  onPackOrder?: (order: Order) => void;
}) {
  const searchParams = useSearchParams();
  const managementScope = `${searchParams.toString()}:${managementQuery}`;
  const [managementPagination, setManagementPagination] = useNavigationState(
    `orders:${ownerId}:claimPage`,
    { scope: managementScope, page: 1 },
  );
  const managementTotalPages = Math.max(
    1,
    Math.ceil(
      ((managementSubmissions?.length ?? 0) + managementEntries.length) / 10,
    ),
  );
  const managementPage = Math.min(
    managementTotalPages,
    managementPagination.scope === managementScope
      ? managementPagination.page
      : 1,
  );

  const combinedManagementEntries = [
    ...managementEntries.map((entry) => ({ kind: "extra" as const, entry })),
    ...(managementSubmissions ?? []).map((submission) => ({
      kind: "claim" as const,
      submission,
    })),
  ];
  const managementPageEntries = combinedManagementEntries.slice(
    (managementPage - 1) * 10,
    managementPage * 10,
  );

  const [activeTab, setActiveTab] = useNavigationState<ClaimTab>(
    `claims:${ownerId}:${initialTab}:tab`,
    initialTab,
  );
  const [data, setData] = useNavigationState<ClaimFormManagement | null>(
    `claims:${ownerId}:${initialTab}:data`,
    null,
  );
  const [creatingForm, setCreatingForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingForm, setDeletingForm] = useState(false);
  const [exportingProcurement, setExportingProcurement] = useState(false);
  const [formToDelete, setFormToDelete] = useState<{
    id: number;
    title: string;
  } | null>(null);
  const [deleteFormError, setDeleteFormError] = useState("");

  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [customerPhone, setCustomerPhone] = useNavigationState(
    `claims:${ownerId}:${initialTab}:customerPhone`,
    "",
  );
  const [phoneInput, setPhoneInput] = useNavigationState(
    `claims:${ownerId}:${initialTab}:phoneInput`,
    "",
  );
  const previousData = useRef(data);
  useEffect(() => {
    previousData.current = data;
  }, [data]);
  const initialSelection = useRef({
    formId: data?.form?.id,
    page: data?.pagination.page ?? 1,
    phone: customerPhone,
  });
  const [phoneSearchError, setPhoneSearchError] = useState("");
  const [searchingCustomer, setSearchingCustomer] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchController = useRef<AbortController | null>(null);
  const loadSequence = useRef(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [storedIsOpen, setIsOpen] = useState(false);
  const [closesAt, setClosesAt] = useState("");
  const availabilityNow = useDeadlineClock([
    closesAt,
    ...(data?.forms.map((form) => form.closesAt) ?? []),
  ]);
  const isOpen = isClaimFormAcceptingOrders(
    storedIsOpen,
    closesAt,
    availabilityNow,
  );
  useEffect(() => {
    if (storedIsOpen && hasClaimFormDeadlinePassed(closesAt, availabilityNow))
      setIsOpen(false);
  }, [storedIsOpen, closesAt, availabilityNow]);

  const [bannerImagePath, setBannerImagePath] = useState("");
  const [bannerImageUrl, setBannerImageUrl] = useState("");
  const [bannerImageFile, setBannerImageFile] = useState<File | null>(null);
  const [bannerImageRemoved, setBannerImageRemoved] = useState(false);
  const [bannerPosition, setBannerPosition] = useState<ClaimFormBannerPosition>(
    DEFAULT_CLAIM_FORM_BANNER_POSITION,
  );
  const [theme, setTheme] = useState<ClaimFormTheme>(() =>
    getDefaultClaimFormTheme(inventoryName),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [productDrafts, setProductDrafts] = useState<
    Record<string, ProductDraft>
  >({});
  const [allSubmissions, setAllSubmissions] = useState<ClaimSubmission[]>([]);
  const [allSubmissionsLoading, setAllSubmissionsLoading] = useState(false);
  const [customerFilterPhone] = useState("");

  const { markChanged, resetChanged } = useDirtyBack({
    enabled: activeTab !== "submissions" || Boolean(customerPhone),
    priority: 30,
    busy: loading || saving || deletingForm,
    dirty:
      (activeTab === "settings" || activeTab === "appearance") &&
      Boolean(
        bannerImageFile ||
          bannerImageRemoved ||
          (data?.appearance &&
            (JSON.stringify(theme) !== JSON.stringify(data.appearance.theme) ||
              JSON.stringify(bannerPosition) !==
                JSON.stringify(data.appearance.bannerPosition))),
      ),
    onBack: () => {
      if (creatingForm) {
        if (data?.forms.length) {
          cancelNewForm();
          setActiveTab("submissions");
        } else backDashboardPath();
      } else if (activeTab !== "submissions") {
        if (activeTab === "settings" || activeTab === "appearance")
          void load(
            data?.pagination.page ?? 1,
            true,
            data?.form?.id,
            customerPhone || undefined,
          );
        setActiveTab("submissions");
      } else void clearCustomerSearch();
    },
  });

  const reconciliationLoadSequence = useRef(0);
  const invalidateReconciliationRequests = useCallback(() => {
    ++reconciliationLoadSequence.current;
  }, []);
  const loadAllSubmissions = useCallback(async () => {
    if (!ownerId) return;
    const sequence = ++reconciliationLoadSequence.current;
    setAllSubmissionsLoading(true);
    try {
      const result = await fetchAllClaimSubmissions(ownerId);
      if (sequence === reconciliationLoadSequence.current) {
        setAllSubmissions(result.submissions ?? []);
        setError("");
      }
    } catch (error) {
      if (sequence === reconciliationLoadSequence.current) {
        setError(
          error instanceof Error
            ? error.message
            : "顧客對帳資料讀取失敗，請重試。",
        );
      }
      throw error;
    } finally {
      if (sequence === reconciliationLoadSequence.current)
        setAllSubmissionsLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    if (!reconciliationOnly && activeTab !== "checkout") return;
    const refresh = () => {
      void loadAllSubmissions().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      invalidateReconciliationRequests();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [
    activeTab,
    reconciliationOnly,
    loadAllSubmissions,
    invalidateReconciliationRequests,
  ]);

  const load = useCallback(
    async (
      page = 1,
      updateDraft = page === 1,
      formId?: number,
      searchPhone?: string,
      signal?: AbortSignal,
    ) => {
      if (!ownerId) return;
      const sequence = ++loadSequence.current;
      if (updateDraft) {
        resetChanged();
        if (!previousData.current || formId !== previousData.current.form?.id)
          setData(null);
        setSelectedIds(new Set());
        setProductDrafts({});
      }
      setLoading(true);
      setError("");
      try {
        const next = await fetchClaimFormManagement(
          ownerId,
          formId,
          page,
          searchPhone,
          signal,
        );
        if (signal?.aborted || sequence !== loadSequence.current) return false;
        setData(next);
        if (updateDraft) {
          setCreatingForm(!next.form);
          setTitle(next.form?.title ?? "");
          setDescription(next.form?.description ?? "");
          setIsOpen(next.form?.isOpen ?? false);
          setClosesAt(toLocalDateTimeInput(next.form?.closesAt));
          const appearance = next.appearance ?? {
            bannerImagePath: next.form?.bannerImagePath ?? "",
            bannerImageUrl: next.form?.bannerImageUrl ?? "",
            bannerPosition:
              next.form?.bannerPosition ?? DEFAULT_CLAIM_FORM_BANNER_POSITION,
            theme: next.form?.theme ?? getDefaultClaimFormTheme(inventoryName),
          };
          setBannerImagePath(appearance.bannerImagePath ?? "");
          setBannerImageUrl(appearance.bannerImageUrl ?? "");
          setBannerImageFile(null);
          setBannerImageRemoved(false);
          setBannerPosition(
            appearance.bannerPosition ?? DEFAULT_CLAIM_FORM_BANNER_POSITION,
          );
          setTheme(appearance.theme ?? getDefaultClaimFormTheme(inventoryName));
          setSelectedIds(
            new Set(next.form?.products.map((product) => product.productId)),
          );
          setProductDrafts(
            Object.fromEntries(
              (next.form?.products ?? []).map((product) => [
                product.productId,
                {
                  price: String(product.price),
                  maxQuantity: String(product.maxQuantity),
                  isEnabled: product.isEnabled,
                },
              ]),
            ),
          );
          if (!next.form) setActiveTab("settings");
        }
        return true;
      } catch (loadError) {
        if (signal?.aborted || sequence !== loadSequence.current) return false;
        setError(
          loadError instanceof Error ? loadError.message : "訂購資料載入失敗",
        );
        return false;
      } finally {
        if (sequence === loadSequence.current) setLoading(false);
      }
    },
    [inventoryName, ownerId, resetChanged, setData, setActiveTab],
  );

  useEffect(() => {
    const initial = initialSelection.current;
    void load(initial.page, true, initial.formId, initial.phone || undefined);
  }, [load]);

  useEffect(() => {
    setSearchingCustomer(false);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchController.current?.abort();
    };
  }, [ownerId, data?.form?.id, activeTab]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      if (p.dbId) map.set(p.dbId, p);
    }
    return map;
  }, [products]);

  const selectedClaimProducts = useMemo(
    () =>
      Array.from(selectedIds).flatMap((productId) => {
        const product = productMap.get(productId);
        const draft =
          productDrafts[productId] ??
          (product ? defaultProductDraft(product) : undefined);
        if (!draft || !product) return [];
        return [
          {
            productId,
            name: product.name.trim(),
            price: draft.price.trim() === "" ? Number.NaN : Number(draft.price),
            maxQuantity:
              draft.maxQuantity.trim() === ""
                ? Number.NaN
                : Number(draft.maxQuantity),
            isEnabled: draft.isEnabled,
          },
        ];
      }),
    [productDrafts, productMap, selectedIds],
  );

  const hasInvalidProductSettings = selectedClaimProducts.some(
    (product) =>
      !product.name ||
      product.name.length > 300 ||
      !Number.isFinite(product.price) ||
      product.price < 0 ||
      product.price > 9_999_999_999.99 ||
      Math.abs(product.price * 100 - Math.round(product.price * 100)) >= 1e-7 ||
      !Number.isInteger(product.maxQuantity) ||
      product.maxQuantity < 1 ||
      product.maxQuantity > 99,
  );

  const currentForm = creatingForm ? null : (data?.form ?? null);
  const formCount = data?.forms.length ?? 0;
  const canSwitchForm = creatingForm ? formCount > 0 : formCount > 1;
  const publicPath = currentForm?.publicToken
    ? `/form/${currentForm.publicToken}`
    : "";

  async function removeSubmission(submissionId: number, formId: number) {
    await deleteClaimSubmission({
      ownerId,
      formId,
      submissionId,
    });
  }

  async function removeCustomerSubmission(
    submissionId: number,
    formId: number,
    source: ClaimSubmission["source"] = "claim",
    expectedUpdatedAt?: string,
  ) {
    if (source === "bundle") {
      await deleteBundleClaimOrder({
        ownerId,
        orderId: submissionId,
        expectedUpdatedAt,
      });
    } else {
      await removeSubmission(submissionId, formId);
    }
    if (currentForm) {
      await load(1, false, currentForm.id, customerPhone || undefined);
    }
  }

  async function recordCustomerPayment(input: {
    source: ClaimSubmission["source"];
    submissionId: number;
    amount: number;
    transferredAt: string;
    payerAccountLastFive: string;
    note: string;
  }) {
    if (input.source === "bundle") {
      await performBundleClaimAction({
        action: "record_payment",
        ownerId,
        orderId: input.submissionId,
        transferredAt: input.transferredAt,
        payerAccountLastFive: input.payerAccountLastFive,
        note: input.note,
      });
      return;
    }
    await recordClaimSubmissionPayment({
      ownerId,
      submissionId: input.submissionId,
      amount: input.amount,
      transferredAt: input.transferredAt,
      payerAccountLastFive: input.payerAccountLastFive,
      note: input.note,
    });
  }

  async function removeCustomerPayment(
    paymentId: number,
    submission: ClaimSubmission,
  ) {
    if (submission.source === "bundle") {
      await performBundleClaimAction({
        action: "reverse_payment",
        ownerId,
        orderId: submission.id,
      });
      return;
    }
    await deleteClaimSubmissionPayment({ ownerId, paymentId });
  }

  async function runCustomerSearch(query: string) {
    if (!currentForm) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setPhoneSearchError("");
    setSearchingCustomer(true);
    const normalized = query.trim();
    try {
      const loaded = await load(
        1,
        false,
        currentForm.id,
        normalized || undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!loaded) throw new Error("顧客紀錄查詢失敗，請稍後再試。");
      setCustomerPhone(normalized);
    } catch (searchError) {
      if (!controller.signal.aborted)
        setPhoneSearchError(
          searchError instanceof Error
            ? searchError.message
            : "顧客紀錄查詢失敗，請稍後再試。",
        );
    } finally {
      if (searchController.current === controller) setSearchingCustomer(false);
    }
  }

  function changeCustomerSearch(value: string) {
    setPhoneInput(value);
    setPhoneSearchError("");
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchController.current?.abort();
    searchTimer.current = setTimeout(() => void runCustomerSearch(value), 300);
  }

  async function clearCustomerSearch() {
    setPhoneInput("");
    await runCustomerSearch("");
  }

  function startNewForm() {
    setCreatingForm(true);
    setActiveTab("settings");
    setCustomerPhone("");
    setPhoneInput("");
    setPhoneSearchError("");
    setError("");
    setSavedMessage("");
    setTitle("");
    setDescription("");
    setIsOpen(false);
    setClosesAt("");
    const appearance = data?.appearance;
    if (appearance) {
      setBannerImagePath(appearance.bannerImagePath ?? "");
      setBannerImageUrl(appearance.bannerImageUrl ?? "");
      setBannerPosition(
        appearance.bannerPosition ?? DEFAULT_CLAIM_FORM_BANNER_POSITION,
      );
      setTheme(appearance.theme ?? getDefaultClaimFormTheme(inventoryName));
    }
    setBannerImageFile(null);
    setBannerImageRemoved(false);
    setSelectedIds(new Set());
    setProductDrafts({});
  }

  function selectForm(formId: number) {
    if (currentForm?.id === formId) return;
    setCreatingForm(false);
    setCustomerPhone("");
    setPhoneInput("");
    setPhoneSearchError("");
    setSavedMessage("");
    void load(1, true, formId);
  }

  function cancelNewForm() {
    const defaultFormId = data?.forms[0]?.id;
    if (defaultFormId) {
      selectForm(defaultFormId);
    } else {
      startNewForm();
    }
  }

  function requestFormDeletion() {
    if (!currentForm || loading || saving || deletingForm) return;
    setDeleteFormError("");
    setFormToDelete({ id: currentForm.id, title: currentForm.title });
  }

  async function removeForm() {
    if (!formToDelete || deletingForm) return;
    const { id: formId, title: formTitle } = formToDelete;
    setDeleteFormError("");
    setDeletingForm(true);
    setError("");
    setSavedMessage("");
    try {
      await deleteClaimForm({
        ownerId,
        formId,
      });

      setFormToDelete(null);
      const remainingForms =
        data?.forms.filter((form) => form.id !== formId) ?? [];
      const nextFormId = remainingForms[0]?.id;

      if (nextFormId) {
        setCreatingForm(false);
        await load(1, true, nextFormId);
      } else {
        startNewForm();
        await load(1, true);
      }
      setSavedMessage(`已成功移除「${formTitle}」IP 訂購頁。`);
    } catch (removeError) {
      setDeleteFormError(
        removeError instanceof Error
          ? removeError.message
          : "移除 IP 訂購失敗，請稍後再試。",
      );
    } finally {
      setDeletingForm(false);
    }
  }

  async function save(
    customIsOpen?: boolean,
    savedArea: "settings" | "appearance" = "settings",
  ) {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("請填寫 IP 名稱／訂購標題。");
      return;
    }
    const missingItemNames =
      selectedIds.size > 1 &&
      products.some(
        (product) =>
          product.dbId &&
          selectedIds.has(product.dbId) &&
          product.preorderItemName === "",
      );
    if (missingItemNames) {
      setError(
        "多品表單請先編輯商品，補上每一款的品項名稱，例如 A款、全員款或肖像款。",
      );
      return;
    }
    if (hasInvalidProductSettings) {
      setError("請確認公開商品的名稱、金額與單次數量上限。");
      return;
    }
    setSaving(true);
    setError("");
    setSavedMessage("");
    const isNewForm = !currentForm;
    const nextIsOpen = customIsOpen !== undefined ? customIsOpen : isOpen;
    let uploadedBannerPath = "";
    try {
      let nextBannerPath = bannerImageRemoved ? "" : bannerImagePath;
      if (bannerImageFile) {
        const bannerImage = await createClaimFormBannerImage(bannerImageFile);
        uploadedBannerPath = await uploadClaimFormBanner(bannerImage, ownerId);
        nextBannerPath = uploadedBannerPath;
      }

      const saved = await saveClaimForm({
        formId: currentForm?.id,
        ownerId,
        title: trimmedTitle,
        description: description.trim(),
        isOpen: nextIsOpen,
        closesAt: closesAt ? new Date(closesAt).toISOString() : undefined,
        bannerImagePath: nextBannerPath,
        bannerPosition,
        theme,
        products: selectedClaimProducts,
      });
      if (bannerImagePath && bannerImagePath !== nextBannerPath) {
        await removeClaimFormBanner(bannerImagePath).catch(() => undefined);
      }
      setCreatingForm(false);
      await load(1, true, saved.formId, customerPhone || undefined);
      setSavedMessage(
        isNewForm
          ? `「${trimmedTitle}」IP 訂購頁已成功建立！`
          : savedArea === "appearance"
            ? "表單外觀已儲存，並套用至此庫藏所有 IP 訂購頁。"
            : nextIsOpen && !hasClaimFormDeadlinePassed(closesAt)
              ? "設定已儲存，公開頁目前可接受訂購。"
              : "設定已儲存。",
      );
    } catch (saveError) {
      if (uploadedBannerPath) {
        await removeClaimFormBanner(uploadedBannerPath).catch(() => undefined);
      }
      setError(
        saveError instanceof Error ? saveError.message : "訂購設定儲存失敗",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleOpenState() {
    const nextState = !isOpen;
    await save(nextState);
  }

  async function downloadSummary() {
    if (!data || exportingProcurement) return;
    const exportTitle = currentForm?.title || "訂購";
    const totals = data.productTotals;
    setExportingProcurement(true);
    setError("");
    try {
      const { buildPaidProcurementExcel } = await import(
        "@/lib/procurement-excel"
      );
      const { buffer } = await buildPaidProcurementExcel(totals, products);
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${exportTitle.replace(/[/\\?%*:|"<>]/g, "_").slice(0, 100)}-採購統計-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "採購檔案下載失敗，請重試。",
      );
    } finally {
      setExportingProcurement(false);
    }
  }

  if (managementSubmissions && data) {
    return (
      <ClaimSubmissionsView
        ownerId={ownerId}
        fixedView="customers"
        additionalEntries={managementPageEntries.flatMap((entry) =>
          entry.kind === "extra" ? [entry.entry] : [],
        )}
        products={products}
        renderFulfillment={(submission) => (
          <FulfillmentActions
            key={`${submission.source}:${submission.id}`}
            ownerId={ownerId}
            submission={submission}
            products={products}
            order={orders.find((order) =>
              submission.source === "claim"
                ? order.claimSubmissionId === submission.id
                : order.bundleClaimOrderId === submission.id,
            )}
            onPack={onPackOrder}
            onReload={async () => {
              await onManagementReload?.();
            }}
          />
        )}
        data={{
          ...data,
          form: null,
          submissions: managementPageEntries.flatMap((entry) =>
            entry.kind === "claim" ? [entry.submission] : [],
          ),
          pagination: {
            page: managementPage,
            pageSize: 10,
            total: combinedManagementEntries.length,
            totalPages: managementTotalPages,
          },
        }}
        loading={loading}
        orders={orders}
        customerPhone=""
        publicPath=""
        isOpen={false}
        onToggleOpen={async () => {}}
        onNavigateToSettings={() => pushDashboardPath("/claims")}
        onClearCustomerSearch={async () => {}}
        onReload={async (page = managementPage) => {
          const nextPage = Math.max(1, Math.min(page, managementTotalPages));
          setManagementPagination({ scope: managementScope, page: nextPage });
          if (nextPage === managementPage) await onManagementReload?.();
        }}
        onDeleteSubmission={removeCustomerSubmission}
        onDownloadSummary={() => void downloadSummary()}
        downloadingSummary={exportingProcurement}
        onRecordPayment={recordCustomerPayment}
        onNavigateToCustomerCheckout={(phone) =>
          pushDashboardPath(`/orders?customer=${encodeURIComponent(phone)}`)
        }
      />
    );
  }

  const reconciliationSource = getOrderSourceFilter(searchParams.get("source"));
  const reconciliationRows = filterClaimOrders(
    searchParams.has("claimForm")
      ? filterClaimProductOrders(allSubmissions, {
          formId: searchParams.get("claimForm") ?? "",
          productId: searchParams.get("productId") ?? "",
          sku: searchParams.get("sku") ?? "",
          name: searchParams.get("productName") ?? "",
          payment: searchParams.get("payment") ?? "all",
        })
      : allSubmissions,
    reconciliationSource === "general" ? "all" : reconciliationSource,
    "",
  );
  if (reconciliationOnly) {
    return (
      <>
        {error && <ErrorMessage className="text-danger">{error}</ErrorMessage>}
        <ClaimCustomersView
          ownerId={ownerId}
          products={products}
          orders={orders}
          onPackOrder={onPackOrder}
          onReloadFulfillment={async () => {
            await onReloadProducts?.();
            await loadAllSubmissions();
          }}
          key={searchParams.get("customer") ?? ""}
          submissions={reconciliationRows}
          additionalEntries={managementEntries}
          onFindCustomer={(phone) =>
            pushDashboardPath(`/orders?customer=${encodeURIComponent(phone)}`)
          }
          loading={allSubmissionsLoading || (loading && !data)}
          inventoryName={inventoryName}
          officialLineId={data?.officialLineId}
          transferAccount={data?.transferAccount}
          onRecordPayment={recordCustomerPayment}
          onDeletePayment={removeCustomerPayment}
          onDeleteSubmission={removeCustomerSubmission}
          onReload={() => loadAllSubmissions()}
          initialSearchQuery={
            searchParams.get("customer") ?? searchParams.get("order") ?? ""
          }
        />
      </>
    );
  }

  if (loading && !data) {
    return <LoadingState text="正在讀取訂購資料…" />;
  }

  if (!data && error) {
    return (
      <div className="rounded-[8px] border border-danger/20 bg-white px-6 py-10 text-center">
        <p className="m-0 text-[14px] text-danger">{error}</p>
        <RefreshButton
          label="重新讀取"
          loading={loading}
          onClick={() => void load()}
          className="mt-5"
        />
      </div>
    );
  }

  return (
    <>
      <div
        className="w-full min-w-0 max-w-full space-y-5 [&_.shadow-sm]:shadow-none! [&_.shadow-md]:shadow-none! [&_.shadow-lg]:shadow-none! [&_.primary]:shadow-none!"
        onChangeCapture={(event) => {
          if (activeTab === "settings" || activeTab === "appearance")
            markChanged(event);
        }}
      >
        {phoneSearchError && (
          <ErrorMessage
            id="claim-header-phone-error"
            className="rounded-[8px] bg-danger-soft px-4 py-3 text-[13px] text-danger"
            as="div"
          >
            {phoneSearchError}
          </ErrorMessage>
        )}
        <div className="grid min-w-0 gap-5 rounded-[8px] border border-line bg-white p-5 md:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] xl:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-primary-soft text-primary">
              <Link2 size={19} />
            </span>
            <div className="min-w-0">
              <span className="eyebrow">一個 IP，一個專屬連結</span>
              <h2 className="mb-0 mt-0.5 text-[18px] font-bold text-dark">
                IP 訂購連結
              </h2>
            </div>
          </div>

          <div className="grid w-full min-w-0 grid-cols-2 items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <select
              className={`${styles.selector} col-span-2 min-h-11 w-full min-w-0 max-w-full rounded-[8px] border border-line bg-white px-3 text-[14px] font-semibold text-dark disabled:cursor-default disabled:bg-white disabled:text-dark disabled:opacity-100 disabled:[-webkit-text-fill-color:var(--color-dark)] sm:col-span-1`}
              aria-label="選擇 IP 訂購連結"
              title={
                canSwitchForm
                  ? "切換 IP 訂購連結"
                  : "目前沒有其他 IP 訂購可切換"
              }
              value={
                creatingForm ? "new" : currentForm ? String(currentForm.id) : ""
              }
              onChange={(event) => {
                if (event.target.value === "new") return;
                selectForm(Number(event.target.value));
              }}
              disabled={loading || saving || !canSwitchForm}
            >
              {!currentForm && !creatingForm && (
                <option value="">尚未建立 IP 訂購</option>
              )}
              {creatingForm && <option value="new">新增 IP（尚未發佈）</option>}
              {data?.forms.map((form) => (
                <option key={form.id} value={form.id}>
                  {form.title} ·{" "}
                  {isClaimFormAcceptingOrders(
                    form.isOpen,
                    form.closesAt,
                    availabilityNow,
                  )
                    ? "接單中"
                    : "已暫停"}
                </option>
              ))}
            </select>
            {creatingForm ? (
              data?.forms &&
              data.forms.length > 0 && (
                <button
                  type="button"
                  className="outline min-h-11 w-full min-w-0 justify-center whitespace-nowrap text-[13px] sm:w-auto"
                  onClick={cancelNewForm}
                  disabled={saving || loading}
                >
                  <X size={16} />
                  取消新增
                </button>
              )
            ) : (
              <button
                type="button"
                className="primary min-h-11 w-full min-w-0 justify-center whitespace-nowrap text-[13px] sm:w-auto"
                onClick={startNewForm}
                disabled={creatingForm || saving || deletingForm}
              >
                <Plus size={16} />
                新增 IP 訂購
              </button>
            )}
            {currentForm && !creatingForm && (
              <button
                type="button"
                className="outline min-h-11 w-full min-w-0 justify-center whitespace-nowrap text-[13px] text-danger hover:border-danger hover:bg-danger-soft sm:w-auto"
                onClick={requestFormDeletion}
                disabled={saving || loading || deletingForm}
                title={`移除「${currentForm.title}」IP 訂購頁`}
              >
                {deletingForm ? <Spinner size={16} /> : <Trash2 size={16} />}
                移除 IP
              </button>
            )}
          </div>
        </div>

        {/* Top Tab Navigation */}
        <div className="flex flex-col items-stretch gap-3 border-b border-line pb-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 xl:flex xl:w-auto xl:items-center">
            <button
              type="button"
              className={`flex min-h-12 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-[8px] px-2 py-2.5 text-[13px] font-semibold transition md:gap-2 md:px-4 md:text-[14px] ${
                activeTab === "submissions"
                  ? "bg-primary text-white shadow-sm"
                  : "text-muted hover:bg-light hover:text-dark"
              }`}
              onClick={() => currentForm && setActiveTab("submissions")}
              disabled={!currentForm}
            >
              <ClipboardList className="shrink-0" size={17} />
              <span className="min-w-0 text-center leading-tight">
                採購統計
              </span>
              {currentForm && data?.summary.customerCount ? (
                <span
                  className={`hidden shrink-0 whitespace-nowrap rounded-[8px] px-1.5 py-0.5 text-[10px] font-bold sm:inline-flex md:px-2 md:text-[11px] ${activeTab === "submissions" ? "bg-white/25 text-white" : "bg-light text-muted"}`}
                >
                  累計 {data.summary.customerCount}
                  <span className="hidden sm:inline"> 人</span>
                </span>
              ) : null}
            </button>

            <button
              type="button"
              className={`flex min-h-12 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-[8px] px-2 py-2.5 text-[13px] font-semibold transition md:gap-2 md:px-4 md:text-[14px] ${
                activeTab === "settings"
                  ? "bg-primary text-white shadow-sm"
                  : "text-muted hover:bg-light hover:text-dark"
              }`}
              onClick={() => setActiveTab("settings")}
            >
              <Settings2 className="shrink-0" size={17} />
              <span className="min-w-0 text-center leading-tight">
                <span className="xl:hidden">商品設定</span>
                <span className="hidden xl:inline">表單與商品設定</span>
              </span>
              {selectedIds.size > 0 && (
                <span
                  className={`hidden shrink-0 whitespace-nowrap rounded-[8px] px-1.5 py-0.5 text-[10px] font-bold sm:inline-flex md:px-2 md:text-[11px] ${activeTab === "settings" ? "bg-white/25 text-white" : "bg-light text-muted"}`}
                >
                  {selectedIds.size}
                  <span className="hidden sm:inline"> 項</span>
                </span>
              )}
            </button>

            <button
              type="button"
              className={`flex min-h-12 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-[8px] px-1 py-2.5 text-[13px] font-semibold transition md:gap-2 md:px-4 md:text-[14px] ${
                activeTab === "appearance"
                  ? "bg-primary text-white shadow-sm"
                  : "text-muted hover:bg-light hover:text-dark"
              }`}
              onClick={() => setActiveTab("appearance")}
            >
              <Palette className="shrink-0" size={17} />
              <span className="min-w-0 text-center leading-tight">
                表單外觀
              </span>
            </button>
          </div>

          {currentForm?.publicToken && (
            <span className="w-full text-[12px] text-muted xl:w-auto xl:shrink-0 xl:text-right">
              表單狀態：
              <b
                className={isOpen ? "text-success font-semibold" : "text-muted"}
              >
                {isOpen ? " 開放接單中" : " 已停止接單"}
              </b>
            </span>
          )}
        </div>

        {/* Tab Content */}
        {activeTab === "submissions" && data && currentForm && (
          <ClaimSubmissionsView
            ownerId={ownerId}
            fixedView="procurement"
            products={products}
            data={data}
            loading={loading}
            orders={orders}
            customerPhone={customerPhone}
            publicPath={publicPath}
            isOpen={isOpen}
            onToggleOpen={toggleOpenState}
            onNavigateToSettings={() => setActiveTab("settings")}
            onClearCustomerSearch={clearCustomerSearch}
            searchControls={
              <section
                className="min-w-0 rounded-[8px] border border-line bg-white p-4 md:p-5"
                aria-label="訂購搜尋"
              >
                <SearchField
                  className="w-full"
                  value={phoneInput}
                  onChange={changeCustomerSearch}
                  label="搜尋顧客暱稱、電話或確認編號"
                  placeholder="搜尋顧客暱稱、電話或確認編號"
                  maxLength={100}
                  busy={searchingCustomer}
                  invalid={Boolean(phoneSearchError)}
                  describedBy={
                    phoneSearchError ? "claim-header-phone-error" : undefined
                  }
                  onSearch={() => runCustomerSearch(phoneInput)}
                  onClear={clearCustomerSearch}
                  clearLabel="清除顧客搜尋"
                  shortcut
                />
              </section>
            }
            onReload={async (page) => {
              await load(
                page ?? 1,
                false,
                currentForm.id,
                customerPhone || undefined,
              );
            }}
            onDeleteSubmission={removeCustomerSubmission}
            onDownloadSummary={() => void downloadSummary()}
            downloadingSummary={exportingProcurement}
            onNavigateToCustomerCheckout={(phone) => {
              pushDashboardPath(
                `/orders?customer=${encodeURIComponent(phone)}`,
              );
            }}
            onRecordPayment={recordCustomerPayment}
          />
        )}

        {activeTab === "checkout" && (
          <ClaimCustomersView
            ownerId={ownerId}
            products={products}
            orders={orders}
            onPackOrder={onPackOrder}
            onReloadFulfillment={async () => {
              await onReloadProducts?.();
              await loadAllSubmissions();
            }}
            submissions={allSubmissions}
            loading={allSubmissionsLoading}
            inventoryName={inventoryName}
            officialLineId={data?.officialLineId}
            transferAccount={data?.transferAccount}
            onRecordPayment={recordCustomerPayment}
            onDeletePayment={removeCustomerPayment}
            onDeleteSubmission={removeCustomerSubmission}
            onReload={() => loadAllSubmissions()}
            initialSearchQuery={customerFilterPhone}
          />
        )}

        {activeTab === "settings" && (
          <ClaimProductSettings
            ownerId={ownerId}
            inventoryName={inventoryName}
            products={products}
            form={currentForm}
            title={title}
            setTitle={setTitle}
            description={description}
            setDescription={setDescription}
            isOpen={isOpen}
            setIsOpen={setIsOpen}
            closesAt={closesAt}
            setClosesAt={setClosesAt}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            productDrafts={productDrafts}
            setProductDrafts={setProductDrafts}
            saving={saving}
            error={error}
            savedMessage={savedMessage}
            onSave={() => save()}
            publicPath={publicPath}
            onReloadProducts={onReloadProducts}
            onProductsMerged={async () => {
              const refreshed = await load(
                data?.pagination.page ?? 1,
                false,
                currentForm?.id,
                customerPhone || undefined,
              );
              if (!refreshed) throw new Error("合併後訂購資料重新載入失敗");
              setAllSubmissions([]);
            }}
            onNavigateToSubmissions={
              currentForm ? () => setActiveTab("submissions") : undefined
            }
            onDeleteForm={
              currentForm && !creatingForm ? requestFormDeletion : undefined
            }
            deletingForm={deletingForm}
            onCancelNew={
              creatingForm && data?.forms && data.forms.length > 0
                ? cancelNewForm
                : undefined
            }
          />
        )}

        {activeTab === "appearance" && (
          <div className="w-full min-w-0 max-w-full space-y-6 lg:pb-28">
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

            <ClaimFormAppearanceSettings
              inventoryName={inventoryName}
              title={title}
              description={description}
              bannerImageUrl={bannerImageUrl}
              bannerImageFile={bannerImageFile}
              bannerImageRemoved={bannerImageRemoved}
              bannerPosition={bannerPosition}
              onSelectBannerImage={(file) => {
                setBannerImageFile(file);
                setBannerImageRemoved(false);
                setBannerPosition(DEFAULT_CLAIM_FORM_BANNER_POSITION);
              }}
              onRemoveBannerImage={() => {
                setBannerImageFile(null);
                setBannerImageRemoved(true);
                setBannerPosition(DEFAULT_CLAIM_FORM_BANNER_POSITION);
              }}
              onBannerPositionChange={setBannerPosition}
              theme={theme}
              onThemeChange={setTheme}
              disabled={saving}
            />

            <div className="claim-fixed-actions rounded-[8px] border border-line bg-white lg:rounded-none lg:border-x-0 lg:border-b-0 lg:bg-white/95 lg:backdrop-blur-md">
              <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-9">
                <span className="text-[13px] font-semibold text-dark">
                  此庫藏所有 IP 訂購頁共用這組外觀
                </span>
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
                  <button
                    type="button"
                    className="primary min-h-10 flex-1 justify-center sm:min-w-[150px] sm:flex-none"
                    disabled={
                      saving || !title.trim() || hasInvalidProductSettings
                    }
                    onClick={() => void save(undefined, "appearance")}
                  >
                    {saving ? <Spinner size={17} /> : <Send size={17} />}
                    {saving
                      ? "儲存中…"
                      : currentForm
                        ? "儲存表單外觀"
                        : "發佈訂購頁"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      {formToDelete && (
        <TypedDeleteDialog
          title="移除 IP 訂購頁"
          busy={deletingForm}
          error={deleteFormError}
          onClose={() => {
            if (!deletingForm) setFormToDelete(null);
          }}
          onConfirm={() => void removeForm()}
        >
          <p>
            即將永久刪除「<strong>{formToDelete.title}</strong>」IP 訂購頁。
          </p>
          <p>
            此 IP 的商品設定、公開連結與全部顧客訂購紀錄將一併刪除，且無法復原。
          </p>
        </TypedDeleteDialog>
      )}
    </>
  );
}
