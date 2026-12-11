"use client";

import { useEffect, useState } from "react";

// Wake at the next deadline rather than polling. Recheck after a background tab
// or suspended device resumes, and split waits longer than the browser timer limit.
export function useDeadlineClock(deadlines: Array<string | null | undefined>) {
  const [now, setNow] = useState(Date.now);
  const deadlineKey = deadlines.filter(Boolean).join("|");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timestamps = deadlineKey
      .split("|")
      .map(Date.parse)
      .filter(Number.isFinite);
    function refresh() {
      if (timer) clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      const next = Math.min(
        ...timestamps.filter((deadline) => deadline > current),
      );
      if (Number.isFinite(next))
        timer = setTimeout(refresh, Math.min(next - current, 2_147_483_647));
    }
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [deadlineKey]);
  return now;
}
