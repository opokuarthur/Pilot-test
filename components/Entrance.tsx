"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { EmblemScene } from "@/lib/emblem-scene";
import { SECTIONS, SOCIALS } from "@/lib/site";
import { useLoading } from "./Loader";
import { useFlash } from "./Weather";

export default function Entrance() {
  const { loading, hold, onLeave } = useLoading();
  const flash = useFlash();
  const stage = useRef<HTMLCanvasElement>(null);
  const scene = useRef<EmblemScene | null>(null);
  const [view, setView] = useState<"loading" | "3d" | "flat">("loading");
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const release = hold();
    const settle = (result: "3d" | "flat") => {
      setView(result);
      release();
    };
    const darkMode = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => scene.current?.setDark(darkMode.matches);
    darkMode.addEventListener("change", applyTheme);
    import("@/lib/emblem-scene")
      .then(({ createEmblemScene }) => {
        if (cancelled || !stage.current) return;
        scene.current = createEmblemScene(stage.current, flash, () => settle("3d"));
        applyTheme();
      })
      .catch(() => {
        if (!cancelled) settle("flat");
      });
    return () => {
      cancelled = true;
      release();
      darkMode.removeEventListener("change", applyTheme);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [flash, hold]);

  // The wings assemble only once the loader has lifted.
  useEffect(() => {
    if (!loading && view === "3d") scene.current?.start();
  }, [loading, view]);

  useEffect(
    () =>
      onLeave(async () => {
        setLeaving(true);
        await scene.current?.exit();
      }),
    [onLeave],
  );

  return (
    <main className={`entrance is-${view}${loading ? " is-waiting" : ""}${leaving ? " is-leaving" : ""}`}>
      <canvas ref={stage} className="stage" aria-hidden="true" />
      {view === "flat" && <div className="emblem flat-emblem" />}
      <div className="threshold">
        <h1 className="unseen">ARISTÉRA</h1>
        <p className="motto">Defined by distinction.</p>
        <nav className="menu" aria-label="Main">
          {SECTIONS.map(({ slug, label }) => (
            <Link key={slug} href={`/${slug}`}>
              {label}
            </Link>
          ))}
        </nav>
        <ul className="socials">
          {SOCIALS.map(({ name, url, icon }) => {
            const glyph = (
              <svg viewBox="0 0 24 24" role="img" aria-label={url ? name : `${name}, coming soon`}>
                <path d={icon} />
              </svg>
            );
            return (
              <li key={name}>
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer">
                    {glyph}
                  </a>
                ) : (
                  <span>{glyph}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="founded">EST. MMXXVI</p>
      </div>
    </main>
  );
}
