import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Assistant } from "../../src/components/assistant/Assistant";
import type { Exchange } from "../../src/components/assistant/AssistantReport";
import styles from "../../styles/components/assistant/Assistant.module.scss";
declare const demoModes: Record<string, string>;
const pages = {
  inventory: "庫存",
  customer: "客人",
  order: "訂單",
  orders: "訂單列表",
  procurement: "叫貨",
  character: "角色",
  work: "作品",
  product: "商品",
  finance: "帳務",
};
const accounts = {
  employee: "管理員",
  staff: "A 庫成員",
  viewer: "僅商品",
  anonymous: "匿名",
  signedout: "未登入",
};
function options(map: Record<string, string>) {
  return Object.entries(map).map(([k, v]) => (
    <option key={k} value={k}>
      {v}
    </option>
  ));
}
function createExchange(
  scope: string,
  user: string,
  page: string,
  mode: string,
  hint: string,
): Exchange {
  let id = crypto.randomUUID(),
    initial = true;
  return async (input, signal) => {
    if ("open" in input && !initial) {
      const previous = id;
      id = crypto.randomUUID();
      void fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: previous, input: { clear: true } }),
        keepalive: true,
      }).catch(() => {});
    }
    const request =
      "open" in input
        ? {
            ...input,
            scope,
            user,
            page,
            mode,
            hint: initial ? hint : undefined,
          }
        : input;
    initial = false;
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, input: request }),
      signal,
      keepalive: "clear" in input,
    });
    const r = await response.json();
    if (response.status === 401 || response.status === 403)
      return {
        state: "denied",
        message:
          response.status === 401 ? "請先登入。" : "沒有此庫藏或查詢的權限。",
      };
    if (response.status === 409)
      return { state: "expired", message: "對話已失效，請關閉後重新選擇。" };
    if (response.status === 422) return r;
    if (!response.ok)
      return {
        state: "unavailable",
        message: "服務暫時無法使用，請重新開啟。",
      };
    return r;
  };
}
function Panel({
  config,
  onClose,
  onReset,
}: {
  config: [string, string, string, string, string];
  onClose: () => void;
  onReset?: () => void;
}) {
  const [exchange] = useState(() => createExchange(...config));
  return (
    <Assistant
      inventory={config[0]}
      name={"智慧助理 · 庫藏 " + config[0]}
      exchange={exchange}
      onClose={onClose}
      onReset={onReset}
    />
  );
}
function Site() {
  const [scope, setScope] = useState("A"),
    [user, setUser] = useState("employee"),
    [page, setPage] = useState("inventory"),
    [mode, setMode] = useState("base"),
    [hint, setHint] = useState(""),
    [open, setOpen] = useState(true);
  const targets: Record<string, Record<string, string>> = scope === "A"
    ? {
        customer: { C1: "客人 1", C2: "客人 2" },
        order: { O1: "O1", O2: "O2", O4: "O4" },
        work: { W1: "星海來信", W2: "夏日航線" },
        character: { R1: "小藍 · 星海來信", R2: "小藍 · 夏日航線" },
        product: { P1: "P1", P2: "P2", P3: "P3" },
        procurement: { T1: "T1", T2: "T2" },
      }
    : {
        customer: { C3: "客人 1" },
        order: { O5: "O5" },
        work: { W1: "星海來信" },
        character: { R1: "小藍 · 星海來信" },
        product: { P4: "P4" },
        procurement: { T3: "T3" },
      };

  return (
    <main className={styles.lab}>
      <header>
        <strong>庫藏 Archive　／　M6 隔離站 · 僅限虛構資料</strong>
        <select
          aria-label="測試庫藏"
          value={scope}
          onChange={(e) => {
            setHint("");
            setMode("base");
            setScope(e.target.value);
          }}
        >
          {options({ A: "庫藏 A", B: "庫藏 B" })}
        </select>
        <select
          aria-label="測試帳號"
          value={user}
          onChange={(e) => {
            setHint("");
            setUser(e.target.value);
          }}
        >
          {options(accounts)}
        </select>
        <select
          aria-label="測試情境"
          value={mode}
          onChange={(e) => {
            setHint("");
            setMode(e.target.value);
          }}
        >
          {options(demoModes)}
        </select>
        <select
          aria-label="目前頁面"
          value={page}
          onChange={(e) => {
            setHint("");
            setPage(e.target.value);
          }}
        >
          {options(pages)}
        </select>
        {targets[page] &&
          mode !== "many" &&
          ["staff", "employee"].includes(user) &&
          (scope === "A" || user === "employee") && (
            <select
              aria-label="頁面選取"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
            >
              {options({ "": "未選取", ...targets[page] })}
            </select>
          )}
        {!open && <button onClick={() => setOpen(true)}>開啟助理</button>}
      </header>
      {open && (
        <Panel
          key={[scope, user, page, mode, hint].join("/")}
          config={[scope, user, page, mode, hint]}
          onReset={hint ? () => setHint("") : undefined}
          onClose={() => {
            setHint("");
            setOpen(false);
          }}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Site />);
