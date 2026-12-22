"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { EmblemScene } from "@/lib/emblem-scene";
import { SECTIONS, SOCIALS } from "@/lib/site";
import { useFlash } from "./Weather";

export default function Entrance() {
  const router = useRouter();
  const flash = useFlash();
  const stage = useRef<HTMLCanvasElement>(null);
  const scene = useRef<EmblemScene | null>(null);
  const [view, setView] = useState<"loading" | "3d" | "flat">("loading");
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const darkMode = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => scene.current?.setDark(darkMode.matches);
    darkMode.addEventListener("change", applyTheme);
    import("@/lib/emblem-scene")
      .then(({ createEmblemScene }) => {
        if (cancelled || !stage.current) return;
        scene.current = createEmblemScene(stage.current, flash, () => setView("3d"));
        applyTheme();
      })
      .catch(() => {
        if (!cancelled) setView("flat");
      });
    return () => {
      cancelled = true;
      darkMode.removeEventListener("change", applyTheme);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [flash]);

  const enter = async (e: MouseEvent, href: string) => {
    // Let people open a section in a new tab, and skip the show without 3D.
    if (e.metaKey || e.ctrlKey || e.shiftKey || !scene.current) return;
    e.preventDefault();
    if (leaving) return;
    setLeaving(true);
    await scene.current.exit();
    router.push(href);
  };

  return (
    <main className={`entrance is-${view}${leaving ? " is-leaving" : ""}`}>
      <canvas ref={stage} className="stage" aria-hidden="true" />
      {view === "flat" && <div className="emblem flat-emblem" />}
      <div className="threshold">
        <h1 className="unseen">ARISTÉRA</h1>
        <p className="motto">Defined by distinction.</p>
        <nav className="menu" aria-label="Main">
          {SECTIONS.map(({ slug, label }) => (
            <Link key={slug} href={`/${slug}`} onClick={(e) => enter(e, `/${slug}`)}>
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
