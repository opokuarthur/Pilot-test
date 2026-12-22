"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { EmblemScene } from "@/lib/emblem-scene";

export default function Entrance() {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<EmblemScene | null>(null);
  const [view, setView] = useState<"loading" | "3d" | "flat">("loading");
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import("@/lib/emblem-scene")
      .then(({ createEmblemScene }) => {
        if (cancelled || !canvas.current) return;
        scene.current = createEmblemScene(canvas.current, () => setView("3d"));
      })
      .catch(() => {
        if (!cancelled) setView("flat");
      });
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const enter = async (e: MouseEvent) => {
    // Let people open the shop in a new tab, and skip the show without 3D.
    if (e.metaKey || e.ctrlKey || e.shiftKey || !scene.current) return;
    e.preventDefault();
    if (leaving) return;
    setLeaving(true);
    await scene.current.exit();
    router.push("/shop");
  };

  return (
    <main className={`entrance is-${view}${leaving ? " is-leaving" : ""}`}>
      <div className="pattern" aria-hidden="true" />
      <canvas ref={canvas} className="stage" aria-hidden="true" />
      {view === "flat" && <img className="flat-emblem" src="/emblem.svg" alt="" />}
      <div className="threshold">
        <h1>ARISTÉRA</h1>
        <p className="motto">Defined by distinction.</p>
        <Link href="/shop" className="enter" onClick={enter}>
          Enter
        </Link>
      </div>
      <footer className="imprint">
        <span>EST. MMXXVI</span>
        <a href="https://www.instagram.com/aristera.club" target="_blank" rel="noreferrer">
          Instagram
        </a>
      </footer>
    </main>
  );
}
