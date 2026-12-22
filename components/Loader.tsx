"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const MIN_MS = 1100; // long enough to read as a moment, not a flicker
const MAX_MS = 8000; // never trap anyone behind the loader

type Loading = {
  loading: boolean;
  /** Keeps the loader up until the returned function is called. */
  hold: () => () => void;
  /** Runs before the loader covers a page being left; returns its own undo. */
  onLeave: (play: () => Promise<void>) => () => void;
};

const LoadingContext = createContext<Loading>({ loading: false, hold: () => () => {}, onLeave: () => () => {} });
export const useLoading = () => useContext(LoadingContext);

/** The spinning eagle shown on first load and between pages. */
export default function Loader({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const shownAt = useRef(0);
  const holds = useRef(new Set<symbol>());
  const leave = useRef<(() => Promise<void>) | null>(null);
  const travelling = useRef(false);
  const here = useRef(pathname);

  const hold = useCallback(() => {
    const key = Symbol();
    holds.current.add(key);
    return () => void holds.current.delete(key);
  }, []);
  const onLeave = useCallback((play: () => Promise<void>) => {
    leave.current = play;
    return () => {
      if (leave.current === play) leave.current = null;
    };
  }, []);
  const show = useCallback(() => {
    shownAt.current = performance.now();
    setLoading(true);
  }, []);

  // A page has arrived: lift the loader once it has had its moment and nothing is holding it.
  useEffect(() => {
    travelling.current = false;
    here.current = pathname;
    if (!shownAt.current) shownAt.current = performance.now();
    const timer = setInterval(() => {
      const shown = performance.now() - shownAt.current;
      if (shown > MAX_MS || (shown > MIN_MS && holds.current.size === 0)) {
        clearInterval(timer);
        setLoading(false);
      }
    }, 50);
    return () => clearInterval(timer);
  }, [pathname]);

  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a");
      if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (link.target === "_blank" || link.origin !== location.origin || link.pathname === here.current) return;
      e.preventDefault();
      if (travelling.current) return;
      travelling.current = true;
      await leave.current?.();
      show();
      router.push(link.pathname + link.search + link.hash);
    };
    window.addEventListener("click", onClick, true);
    // Moving between closets only changes the #hash, which needs no loader.
    const onBack = () => {
      if (location.pathname !== here.current) show();
    };
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onBack);
    };
  }, [router, show]);

  const value = useMemo(() => ({ loading, hold, onLeave }), [loading, hold, onLeave]);
  return (
    <LoadingContext.Provider value={value}>
      {children}
      <div className={`loader${loading ? "" : " is-done"}`} role="status">
        {/* Stacked copies give the flat emblem real thickness as it turns. */}
        <div className="spinner" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="emblem" style={{ transform: `translateZ(${i - 4}px)` }} />
          ))}
        </div>
        <span className="unseen">{loading ? "Loading" : ""}</span>
      </div>
    </LoadingContext.Provider>
  );
}
