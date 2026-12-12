import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { isSharedFund } from "./sharedChain";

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

/** The wall clock in whole seconds, ticking every second: countdowns follow it, not block time (R-81). */
export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Whether `address` is a SharedFund; null while unknown. A failed read is tried again every 3 seconds. */
export function useFundKind(address: string | null) {
  const [known, setKnown] = useState<{ address: string; shared: boolean } | null>(null);
  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ask = () =>
      isSharedFund(address).then(
        (shared) => {
          if (!cancelled) setKnown({ address, shared });
        },
        () => {
          if (!cancelled) retry = setTimeout(ask, 3000);
        },
      );
    void ask();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [address]);
  return known && known.address === address ? known.shared : null;
}
