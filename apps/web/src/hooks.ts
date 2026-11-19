import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

export function usePageTransition() {
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = main.current?.animate?.([{ opacity: 0.36 }, { opacity: 1 }], {
      duration: 180,
      easing: "ease-out",
    });
    return () => animation?.cancel();
  }, [pathname]);

  return main;
}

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
