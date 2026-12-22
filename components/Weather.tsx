"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Storm } from "@/lib/storm";
import { createThunder, type Thunder } from "@/lib/thunder";

const Flash = createContext<() => number>(() => 0);

/** Reads how bright the lightning is right now, so other scenes can react to it. */
export const useFlash = () => useContext(Flash);

/** The storm behind every page except the shop, which is plain white so the clothes lead. */
export default function Weather({ children }: { children: ReactNode }) {
  const sky = useRef<HTMLCanvasElement>(null);
  const bolts = useRef<HTMLCanvasElement>(null);
  const storm = useRef<Storm | null>(null);
  const thunder = useRef<Thunder | null>(null);
  const [sound, setSound] = useState(false);
  const calm = usePathname() === "/shop";
  const flash = useCallback(() => storm.current?.flash() ?? 0, []);

  useEffect(() => {
    if (calm) return;
    let cancelled = false;
    const darkMode = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => storm.current?.setDark(darkMode.matches);
    darkMode.addEventListener("change", applyTheme);
    import("@/lib/storm")
      .then(({ createStorm }) => {
        if (cancelled || !sky.current || !bolts.current) return;
        storm.current = createStorm(sky.current, bolts.current, () => thunder.current?.strike());
        applyTheme();
      })
      .catch(() => {}); // Without WebGL the plain page colour shows instead.
    return () => {
      cancelled = true;
      darkMode.removeEventListener("change", applyTheme);
      storm.current?.dispose();
      storm.current = null;
    };
  }, [calm]);
  useEffect(
    () => () => {
      thunder.current?.stop();
      thunder.current = null;
    },
    [],
  );

  const toggleSound = () => {
    if (thunder.current) {
      thunder.current.stop();
      thunder.current = null;
    } else {
      thunder.current = createThunder();
      thunder.current.strike();
    }
    setSound(thunder.current !== null);
  };

  return (
    <Flash.Provider value={flash}>
      {!calm && (
        <>
          <canvas ref={sky} className="sky" aria-hidden="true" />
          <canvas ref={bolts} className="sky" aria-hidden="true" />
        </>
      )}
      {children}
      {!calm && (
        <button type="button" className="sound" onClick={toggleSound}>
          Thunder {sound ? "on" : "off"}
        </button>
      )}
    </Flash.Provider>
  );
}
