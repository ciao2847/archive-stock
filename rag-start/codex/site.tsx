import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Assistant } from "../../src/components/assistant/Assistant";
import styles from "../../styles/components/assistant/Assistant.module.scss";
declare const demoOptions: Record<string, string>;
declare const questions: { scope: string; id: string; question: string }[];

function Site() {
  const [scope, setScope] = useState("A");
  const [scenario, setScenario] = useState("base");
  const inventory = scope + "-" + scenario;
  return (
    <main className={styles.demo}>
      <h1>庫藏 Archive</h1>
      <p>隔離示範 · 僅使用虛構資料</p>
      <select
        aria-label="測試庫藏"
        value={scope}
        onChange={(e) => {
          setScope(e.target.value);
          setScenario("base");
        }}
      >
        <option value="A">測試庫藏 A</option>
        <option value="B">測試庫藏 B</option>
      </select>
      {scope === "A" && (
        <select
          aria-label="測試情境"
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
        >
          {Object.entries(demoOptions).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      )}
      <Assistant
        key={inventory}
        inventory={inventory}
        name={"測試庫藏 " + scope}
      />
      <details>
        <summary>驗收問題</summary>
        {questions
          .filter((c) => c.scope.split(/\s*->\s*/).includes(scope))
          .map((c) => (
            <p key={c.id}>
              {c.id}　{c.question}
            </p>
          ))}
      </details>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Site />);
