"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { EmblemScene } from "@/lib/emblem-scene";
import { SECTIONS, SOCIALS } from "@/lib/site";

export default function Entrance() {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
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
        if (cancelled || !canvas.current) return;
        scene.current = createEmblemScene(canvas.current, () => setView("3d"));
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
  }, []);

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
      <div className="pattern" aria-hidden="true" />
      <canvas ref={canvas} className="stage" aria-hidden="true" />
      {view === "flat" && <div className="emblem flat-emblem" />}
      <header className="masthead">
        <h1>ARISTÉRA</h1>
        <span>EST. MMXXVI</span>
      </header>
      <div className="threshold">
        <p className="motto">
          <span>Defined by </span>
          <span>Distinction.</span>
        </p>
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
      </div>
    </main>
  );
}
