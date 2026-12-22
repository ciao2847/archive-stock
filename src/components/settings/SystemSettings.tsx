"use client";

import { useEffect, useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Database,
  LogOut,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { DataState } from "@/components/ui/DataState";
import { API_ROUTES } from "@/constants";
import { OFFICIAL_LINE_ID_PATTERN } from "@/lib/claims";
import { PushNotificationSettings } from "@/components/notifications/PushNotificationSettings";
import { InventoryAccountingSettings } from "./InventoryAccountingSettings";
import styles from "../../../styles/components/settings/SystemSettings.module.scss";

/** 系統設定面板。 */
export function SystemSettings({
  isAdmin,
  inventories,
  inventoryDatabases,
  availableUsers,
  selectedInventoryId,
  onInventoryChange,
  onInventoryDatabaseUpdated,
}: {
  isAdmin: boolean;
  inventories: Array<{ id: string; name: string }>;
  inventoryDatabases: Array<{
    id: string;
    name: string;
    ownerIds: string[];
    qrShopeeDestinationUrl: string;
    qrOtherDestinationUrl: string;
    officialLineId: string;
    claimCompletionMessage: string;
    claimTransferEnabled: boolean;
    claimBankCode: string;
    claimBankName: string;
    claimBankBranch: string;
    claimBankAccount: string;
    claimBankAccountName: string;
  }>;
  availableUsers: Array<{ id: string; name: string }>;
  selectedInventoryId: string;
  onInventoryChange: (inventoryId: string) => void;
  onInventoryDatabaseUpdated: () => Promise<unknown>;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("載入中…");
  const [name, setName] = useState("—");
  const [tab, setTab] = useState<"general" | "super">("general");
  const tabsId = useId();
  const activeTab = isAdmin ? tab : "general";
  const [loading, setLoading] = useState(true);
  const [hasAccount, setHasAccount] = useState(false);
  const [creatingDatabase, setCreatingDatabase] = useState(false);
  useEffect(() => {
    void (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setLoading(false);
        return;
      }
      setEmail(user.email || "—");
      const { data } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle();
      setName(data?.display_name || user.email?.split("@")[0] || "使用者");
      setHasAccount(true);
      setLoading(false);
    })();
  }, []);
  async function logout() {
    // A shared phone should stop receiving this account's notifications on logout.
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          await subscription.unsubscribe();
          await fetch("/api/push/subscriptions", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          });
        }
      }
    } catch {
      /* Logout still works if the network or push service is unavailable. */
    }
    queryClient.clear();
    window.localStorage.removeItem("archive-stock-owner-id");
    // 只登出這台裝置；其他裝置的登入不受影響。
    await createClient().auth.signOut({ scope: "local" });
    router.replace("/login");
    router.refresh();
  }
  const cardClass = "card flex gap-5 p-6";
  const iconClass =
    "grid h-12 w-12 shrink-0 place-items-center rounded-[8px] bg-accent-soft text-rust";
  const activeInventory =
    inventoryDatabases.find(
      (inventory) => inventory.id === selectedInventoryId,
    ) ?? inventoryDatabases[0];
  return (
    <DataState
      loading={loading}
      isEmpty={!hasAccount}
      loadingText="正在讀取帳號資料…"
      emptyText="找不到帳號資料"
    >
      <nav
        className={styles.tabs}
        role="tablist"
        aria-label="設定分類"
        onKeyDown={(event) => {
          if (
            !isAdmin ||
            !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
          )
            return;
          event.preventDefault();
          const next =
            event.key === "Home"
              ? "general"
              : event.key === "End"
                ? "super"
                : activeTab === "general"
                  ? "super"
                  : "general";
          setTab(next);
          document.getElementById(`${tabsId}-${next}-tab`)?.focus();
        }}
      >
        {(
          ["general", ...(isAdmin ? ["super"] : [])] as Array<
            "general" | "super"
          >
        ).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            id={`${tabsId}-${item}-tab`}
            aria-selected={activeTab === item}
            aria-controls={`${tabsId}-${item}-panel`}
            tabIndex={activeTab === item ? 0 : -1}
            className={activeTab === item ? "primary" : "outline"}
            onClick={() => setTab(item)}
          >
            {item === "general" ? "一般管理" : "超級管理"}
          </button>
        ))}
      </nav>
      <div
        id={`${tabsId}-general-panel`}
        role="tabpanel"
        aria-labelledby={`${tabsId}-general-tab`}
        hidden={activeTab !== "general"}
      >
        <p className="mb-4 mt-0 text-muted">
          目前庫藏：{activeInventory?.name ?? "尚未綁定庫藏"}
        </p>
        <div className="grid gap-4">
          {activeInventory && (
            <InventoryAccountingSettings
              key={activeInventory.id}
              ownerId={activeInventory.id}
              name={activeInventory.name}
            />
          )}
          <PushNotificationSettings
            inventories={inventories}
            isAdmin={isAdmin}
          />
          {activeInventory && (
            <section className="card p-6">
              <SettingsCardContent
                eyebrow="包裝完成 QR Code"
                title={`${activeInventory.name} 的購買入口`}
              >
                <InventoryQrDestinationEditor
                  key={activeInventory.id}
                  inventory={activeInventory}
                  onSaved={onInventoryDatabaseUpdated}
                />
              </SettingsCardContent>
            </section>
          )}
          {activeInventory && (
            <section className="card p-6">
              <SettingsCardContent
                eyebrow="訂購／配單完成聯繫"
                title={`${activeInventory.name} 的訂購／配單完成設定`}
              >
                <InventoryClaimCheckoutEditor
                  key={activeInventory.id}
                  inventory={activeInventory}
                  onSaved={onInventoryDatabaseUpdated}
                />
              </SettingsCardContent>
            </section>
          )}
        </div>
      </div>
      {isAdmin && (
        <div
          id={`${tabsId}-super-panel`}
          role="tabpanel"
          aria-labelledby={`${tabsId}-super-tab`}
          hidden={activeTab !== "super"}
        >
          <div className="grid gap-4">
            <section className="card col-[1/-1] flex gap-5 p-6 max-lg:col-auto">
              <div className={`${iconClass} bg-primary-soft text-primary`}>
                <UserRound />
              </div>
              <SettingsCardContent eyebrow="使用者資料" title="切換庫藏資料庫">
                <label className="block max-w-[360px]">
                  <span className="sr-only">選擇使用者</span>
                  <select
                    className="mt-1 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
                    value={selectedInventoryId}
                    onChange={(event) => onInventoryChange(event.target.value)}
                    aria-label="選擇庫藏資料庫"
                  >
                    {inventories.map((inventory) => (
                      <option key={inventory.id} value={inventory.id}>
                        {inventory.name}
                      </option>
                    ))}
                  </select>
                </label>
              </SettingsCardContent>
            </section>
            <section className="card col-[1/-1] p-6">
              <div className="flex items-start justify-between gap-3 sm:gap-4">
                <div className="min-w-0 flex-1">
                  <span className="eyebrow">庫藏資料庫權限</span>
                  <h2 className="mb-1 mt-2">命名與擁有者</h2>
                  <p className="mb-5 mt-0 text-muted">
                    每個資料庫至少需要一位擁有者。
                  </p>
                </div>
                <button
                  className="outline shrink-0 whitespace-nowrap"
                  type="button"
                  onClick={() => setCreatingDatabase(true)}
                  disabled={creatingDatabase}
                >
                  新增資料庫
                </button>
              </div>
              <div className="grid gap-4">
                {creatingDatabase && (
                  <InventoryDatabaseEditor
                    inventory={{
                      id: "",
                      name: "",
                      ownerIds: [],
                    }}
                    users={availableUsers}
                    onSaved={async () => {
                      setCreatingDatabase(false);
                      await onInventoryDatabaseUpdated();
                    }}
                  />
                )}
                {inventoryDatabases.map((inventory) => (
                  <InventoryDatabaseEditor
                    key={`${inventory.id}:${inventory.name}:${inventory.ownerIds.join(",")}`}
                    inventory={inventory}
                    users={availableUsers}
                    onSaved={onInventoryDatabaseUpdated}
                  />
                ))}
              </div>
            </section>
            <section className={cardClass}>
              <div className={`${iconClass} bg-secondary-soft text-green`}>
                <Database />
              </div>
              <SettingsCardContent
                eyebrow="資料庫連線"
                title="Supabase"
                description="quhwzldmtmynahvcdfrj.supabase.co"
              >
                <span className="flex items-center gap-1 text-[11px] text-green">
                  <CheckCircle2 className="w-[15px]" />
                  連線正常
                </span>
              </SettingsCardContent>
            </section>
          </div>
        </div>
      )}
      <div className="mt-4 grid gap-4">
        <section className={cardClass}>
          <div className={iconClass}>
            <UserRound />
          </div>
          <SettingsCardContent
            eyebrow="目前帳號"
            title={name}
            description={email}
          >
            <span className="pill green inline-flex items-center gap-1">
              <ShieldCheck size={13} />
              {isAdmin ? "超級管理者" : "一般管理者"}
            </span>
          </SettingsCardContent>
        </section>
        <section className="card col-[1/-1] flex items-center justify-between p-6 max-lg:col-auto max-lg:flex-col max-lg:items-start max-lg:gap-5">
          <div>
            <h2 className="mb-1 mt-0">帳號操作</h2>
          </div>
          <button className="outline danger" onClick={logout}>
            <LogOut />
            登出目前帳號
          </button>
        </section>
      </div>
    </DataState>
  );
}

function InventoryDatabaseEditor({
  inventory,
  users,
  onSaved,
}: {
  inventory: {
    id: string;
    name: string;
    ownerIds: string[];
  };
  users: Array<{ id: string; name: string }>;
  onSaved: () => Promise<unknown>;
}) {
  const [databaseName, setDatabaseName] = useState(inventory.name);
  const [ownerIds, setOwnerIds] = useState(inventory.ownerIds);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    if (!databaseName.trim() || ownerIds.length === 0) {
      setMessage("請輸入名稱並至少選擇一位擁有者");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(API_ROUTES.getInventoryDatabases, {
        method: inventory.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          inventory.id
            ? {
                id: inventory.id,
                name: databaseName.trim(),
                ownerIds,
              }
            : {
                name: databaseName.trim(),
                ownerIds,
              },
        ),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
      };
      if (!response.ok || !result.success) {
        throw new Error(result.error || "儲存失敗");
      }
      await onSaved();
      setMessage("已儲存");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-[8px] border border-line bg-surface p-4">
      <label className="block text-[12px] font-semibold">
        資料庫名稱
        <input
          className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
          value={databaseName}
          maxLength={80}
          onChange={(event) => setDatabaseName(event.target.value)}
        />
      </label>
      <fieldset className="mt-4 border-0 p-0">
        <legend className="text-[12px] font-semibold">擁有者</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {users.map((user) => {
            const checked = ownerIds.includes(user.id);
            return (
              <label
                key={user.id}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[14px]"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setOwnerIds((current) =>
                      checked
                        ? current.filter((id) => id !== user.id)
                        : [...current, user.id],
                    )
                  }
                />
                {user.name}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-4 flex items-center gap-3">
        <button
          className="primary"
          type="button"
          disabled={saving}
          onClick={save}
        >
          {saving ? "儲存中…" : "儲存設定"}
        </button>
        {message && <span className="text-[12px] text-muted">{message}</span>}
      </div>
    </div>
  );
}

function InventoryQrDestinationEditor({
  inventory,
  onSaved,
}: {
  inventory: {
    id: string;
    qrShopeeDestinationUrl: string;
    qrOtherDestinationUrl: string;
  };
  onSaved: () => Promise<unknown>;
}) {
  const [shopeeUrl, setShopeeUrl] = useState(inventory.qrShopeeDestinationUrl);
  const [otherUrl, setOtherUrl] = useState(inventory.qrOtherDestinationUrl);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    const normalizedShopeeUrl = shopeeUrl.trim();
    const normalizedOtherUrl = otherUrl.trim();
    if (
      !isOptionalHttpsUrl(normalizedShopeeUrl) ||
      !isOptionalHttpsUrl(normalizedOtherUrl)
    ) {
      setMessage("購買入口必須是完整的 HTTPS 網址，或留空使用預設值");
      return;
    }

    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(API_ROUTES.getInventoryDatabases, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: inventory.id,
          qrShopeeDestinationUrl: normalizedShopeeUrl,
          qrOtherDestinationUrl: normalizedOtherUrl,
        }),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
      };
      if (!response.ok || !result.success) {
        throw new Error(result.error || "儲存失敗");
      }
      setShopeeUrl(normalizedShopeeUrl);
      setOtherUrl(normalizedOtherUrl);
      await onSaved();
      setMessage("QR 購買入口已更新");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 grid gap-4">
      <label className="block text-[12px] font-semibold">
        蝦皮訂單入口
        <input
          className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
          type="url"
          inputMode="url"
          value={shopeeUrl}
          maxLength={2048}
          placeholder="https://shopee.tw/你的賣場"
          onChange={(event) => setShopeeUrl(event.target.value)}
        />
        <span className="mt-2 block font-normal leading-5 text-muted">
          留空時使用系統原本的蝦皮賣場連結。
        </span>
      </label>
      <label className="block text-[12px] font-semibold">
        其他通路入口
        <input
          className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
          type="url"
          inputMode="url"
          value={otherUrl}
          maxLength={2048}
          placeholder="https://line.me/ti/p/~你的官方帳號"
          onChange={(event) => setOtherUrl(event.target.value)}
        />
        <span className="mt-2 block font-normal leading-5 text-muted">
          留空時使用系統原本的官方 LINE 連結；佛系可將兩欄都設為賣貨便。
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="primary"
          type="button"
          disabled={saving}
          onClick={save}
        >
          {saving ? "儲存中…" : "儲存購買入口"}
        </button>
        {message && <span className="text-[12px] text-muted">{message}</span>}
      </div>
    </div>
  );
}

function InventoryClaimCheckoutEditor({
  inventory,
  onSaved,
}: {
  inventory: {
    id: string;
    officialLineId: string;
    claimCompletionMessage: string;
    claimTransferEnabled: boolean;
    claimBankCode: string;
    claimBankName: string;
    claimBankBranch: string;
    claimBankAccount: string;
    claimBankAccountName: string;
  };
  onSaved: () => Promise<unknown>;
}) {
  const [lineId, setLineId] = useState(inventory.officialLineId);
  const [completionMessage, setCompletionMessage] = useState(
    inventory.claimCompletionMessage,
  );
  const [transferEnabled, setTransferEnabled] = useState(
    inventory.claimTransferEnabled,
  );
  const [bankCode, setBankCode] = useState(inventory.claimBankCode);
  const [bankName, setBankName] = useState(inventory.claimBankName);
  const [bankBranch, setBankBranch] = useState(inventory.claimBankBranch);
  const [bankAccount, setBankAccount] = useState(inventory.claimBankAccount);
  const [bankAccountName, setBankAccountName] = useState(
    inventory.claimBankAccountName,
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    const input = lineId.trim();
    const normalizedLineId =
      input && !input.startsWith("@") ? `@${input}` : input;
    if (normalizedLineId && !OFFICIAL_LINE_ID_PATTERN.test(normalizedLineId)) {
      setMessage("請輸入正確的官方 LINE ID，例如 @youraccount");
      return;
    }
    const normalizedCompletionMessage = completionMessage.trim();
    if (normalizedCompletionMessage.length > 1000) {
      setMessage("訂購完成提醒不可超過 1000 個字");
      return;
    }
    const normalizedBankCode = bankCode.replace(/\D/g, "");
    const normalizedBankName = bankName.trim();
    const normalizedBankBranch = bankBranch.trim();
    const normalizedBankAccount = bankAccount.replace(/\D/g, "");
    const normalizedBankAccountName = bankAccountName.trim();
    if (normalizedBankCode && !/^\d{3}$/.test(normalizedBankCode)) {
      setMessage("銀行代碼請輸入 3 位數字");
      return;
    }
    if (normalizedBankAccount && !/^\d{5,20}$/.test(normalizedBankAccount)) {
      setMessage("匯款帳號請輸入 5～20 位數字");
      return;
    }
    if (
      transferEnabled &&
      (!normalizedBankCode ||
        !normalizedBankName ||
        !normalizedBankAccount ||
        !normalizedBankAccountName)
    ) {
      setMessage("啟用匯款帳號前，請填寫銀行代碼、銀行名稱、帳號與戶名");
      return;
    }

    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(API_ROUTES.updateInventoryOfficialLine, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: inventory.id,
          officialLineId: normalizedLineId,
          claimCompletionMessage: normalizedCompletionMessage,
          claimTransferEnabled: transferEnabled,
          claimBankCode: normalizedBankCode,
          claimBankName: normalizedBankName,
          claimBankBranch: normalizedBankBranch,
          claimBankAccount: normalizedBankAccount,
          claimBankAccountName: normalizedBankAccountName,
        }),
      });
      const result = (await response.json()) as {
        success: boolean;
        error?: string;
      };
      if (!response.ok || !result.success) {
        throw new Error(result.error || "儲存失敗");
      }
      setLineId(normalizedLineId);
      setCompletionMessage(normalizedCompletionMessage);
      setBankCode(normalizedBankCode);
      setBankName(normalizedBankName);
      setBankBranch(normalizedBankBranch);
      setBankAccount(normalizedBankAccount);
      setBankAccountName(normalizedBankAccountName);
      await onSaved();
      setMessage("訂購／配單完成設定已更新");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 grid gap-4">
      <div className="rounded-[8px] border border-line bg-light/50 p-4">
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <b className="block text-[13px] text-dark">完成頁顯示匯款帳號</b>
            <small className="mt-1 block font-normal leading-5 text-muted">
              只有顧客成功送出訂購後才會看到完整帳號。
            </small>
          </span>
          <input
            className="peer sr-only"
            type="checkbox"
            role="switch"
            checked={transferEnabled}
            aria-label="完成頁顯示匯款帳號"
            onChange={(event) => setTransferEnabled(event.target.checked)}
          />
          <span
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${
              transferEnabled ? "bg-success" : "bg-slate-300"
            }`}
            aria-hidden="true"
          >
            <span
              className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${
                transferEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </span>
        </label>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-[12px] font-semibold">
            銀行代碼
            <input
              className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
              type="text"
              inputMode="numeric"
              value={bankCode}
              maxLength={3}
              placeholder="例如 822"
              onChange={(event) =>
                setBankCode(event.target.value.replace(/\D/g, "").slice(0, 3))
              }
            />
          </label>
          <label className="block text-[12px] font-semibold">
            銀行名稱
            <input
              className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
              value={bankName}
              maxLength={80}
              placeholder="例如 中國信託"
              onChange={(event) => setBankName(event.target.value)}
            />
          </label>
          <label className="block text-[12px] font-semibold">
            分行（選填）
            <input
              className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
              value={bankBranch}
              maxLength={100}
              placeholder="例如 西台南分行"
              onChange={(event) => setBankBranch(event.target.value)}
            />
          </label>
          <label className="block text-[12px] font-semibold">
            匯款帳號
            <input
              className="mt-2 block w-full rounded-lg border border-line bg-white p-3 font-mono text-[14px] outline-none max-lg:text-[16px]"
              type="text"
              inputMode="numeric"
              value={bankAccount}
              maxLength={20}
              placeholder="僅輸入數字"
              onChange={(event) =>
                setBankAccount(
                  event.target.value.replace(/\D/g, "").slice(0, 20),
                )
              }
            />
          </label>
          <label className="block text-[12px] font-semibold sm:col-span-2">
            戶名
            <input
              className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
              value={bankAccountName}
              maxLength={100}
              placeholder="匯款帳戶戶名"
              onChange={(event) => setBankAccountName(event.target.value)}
            />
          </label>
        </div>
      </div>

      <label className="block text-[12px] font-semibold">
        官方 LINE ID
        <input
          className="mt-2 block w-full rounded-lg border border-line bg-white p-3 text-[14px] outline-none max-lg:text-[16px]"
          type="text"
          inputMode="text"
          value={lineId}
          maxLength={100}
          placeholder="@youraccount"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => setLineId(event.target.value)}
        />
        <span className="mt-2 block font-normal leading-5 text-muted">
          可輸入有或沒有 @ 的官方帳號 ID；留空時完成頁不顯示 LINE 聯繫按鈕。
        </span>
      </label>
      <label className="block text-[12px] font-semibold">
        訂購完成提醒
        <textarea
          className="mt-2 block min-h-28 w-full resize-y rounded-lg border border-line bg-white p-3 text-[14px] leading-6 outline-none max-lg:text-[16px]"
          value={completionMessage}
          maxLength={1000}
          placeholder={
            lineId.trim()
              ? `訂購成功！請至官方 LINE ${lineId.trim().startsWith("@") ? lineId.trim() : `@${lineId.trim()}`} 結帳，完成付款才算訂購完成。`
              : "訂購成功！請聯繫管理者完成結帳，完成付款才算訂購完成。"
          }
          onChange={(event) => setCompletionMessage(event.target.value)}
        />
        <span className="mt-2 block font-normal leading-5 text-muted">
          留空會使用上方官方 LINE ID
          產生預設提醒；可自行填寫匯款說明、注意事項或自訂提醒。
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="primary"
          type="button"
          disabled={saving}
          onClick={save}
        >
          {saving ? "儲存中…" : "儲存訂購／配單完成設定"}
        </button>
        {message && <span className="text-[12px] text-muted">{message}</span>}
      </div>
    </div>
  );
}

function isOptionalHttpsUrl(value: string) {
  if (!value) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function SettingsCardContent({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 flex-1">
      <span className="eyebrow">{eyebrow}</span>
      <h2 className="mb-1 mt-2">{title}</h2>
      {description && (
        <p className="mb-3 mt-0 text-muted max-lg:[overflow-wrap:anywhere]">
          {description}
        </p>
      )}
      {children}
    </div>
  );
}
