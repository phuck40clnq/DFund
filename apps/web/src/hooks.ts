import { useEffect, useRef } from "react";

/**
 * Re-reads on-chain data in the background so votes cast from another role or device appear
 * without pressing "Đọc lại". Pauses while a transaction is in flight or the tab is hidden.
 */
export function useAutoRefresh(refresh: () => Promise<void>, paused: boolean, intervalMs = 5000) {
  const running = useRef(false);
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      if (running.current || document.hidden) return;
      running.current = true;
      refresh()
        .catch(() => undefined)
        .finally(() => {
          running.current = false;
        });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [refresh, paused, intervalMs]);
}
