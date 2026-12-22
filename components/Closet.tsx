"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClosetScene } from "@/lib/closet-scene";
import { SECTIONS } from "@/lib/site";
import { CATEGORIES, PIECES, imageOf, viewsOf } from "@/lib/wardrobe";
import { useLoading } from "./Loader";

const countLabel = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

/** What the address is asking for: "#caps" opens a closet, "#black-eagle-cap" a piece in it. */
function readHash() {
  const hash = decodeURIComponent(window.location.hash.slice(1));
  const piece = PIECES.find((p) => p.slug === hash);
  const category = CATEGORIES.find((c) => c.slug === (piece?.category ?? hash));
  return { category: category?.slug ?? null, piece: piece?.slug ?? null };
}

export default function Closet() {
  const { hold } = useLoading();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ClosetScene | null>(null);
  const pick = useRef<(index: number) => void>(() => {});
  const [ready, setReady] = useState(false);
  const [flat, setFlat] = useState(false);
  const [route, setRoute] = useState<ReturnType<typeof readHash>>({ category: null, piece: null });
  const [index, setIndex] = useState(0);

  // One rail of categories, then one rail per category.
  const rack = useMemo(
    () =>
      route.category
        ? PIECES.filter((p) => p.category === route.category).map((p) => ({ slug: p.slug, art: p.slug, title: p.name, note: p.colour }))
        : CATEGORIES.map((c) => ({
            slug: c.slug,
            art: c.face,
            title: c.label,
            note: countLabel(PIECES.filter((p) => p.category === c.slug).length),
          })),
    [route.category],
  );
  const shown = rack[Math.min(index, rack.length - 1)];
  const category = CATEGORIES.find((c) => c.slug === route.category);

  const go = useCallback((slug: string) => {
    window.location.hash = slug;
  }, []);
  useEffect(() => {
    pick.current = (i) => rack[i] && go(rack[i].slug);
  }, [rack, go]);

  useEffect(() => {
    const read = () => setRoute(readHash());
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const release = useRef(() => {});
  useEffect(() => {
    let cancelled = false;
    release.current = hold();
    import("@/lib/closet-scene")
      .then(({ createClosetScene }) => {
        if (cancelled || !canvas.current) return;
        scene.current = createClosetScene(canvas.current, { onFocus: setIndex, onPick: (i) => pick.current(i) });
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setFlat(true);
        release.current();
      });
    return () => {
      cancelled = true;
      release.current();
      scene.current?.dispose();
      scene.current = null;
      setReady(false);
    };
  }, [hold]);

  // Refill the rail when the category changes.
  useEffect(() => {
    if (!ready || !scene.current) return;
    const asked = readHash();
    const start = asked.category
      ? rack.findIndex((r) => r.slug === asked.piece)
      : CATEGORIES.findIndex((c) => c.slug === lastCategory.current);
    lastCategory.current = asked.category ?? lastCategory.current;
    setIndex(Math.max(0, start));
    scene.current
      .hang(rack.map((r) => r.art), Math.max(0, start))
      .catch(() => setFlat(true))
      .finally(() => release.current());
  }, [ready, rack]);
  const lastCategory = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !scene.current) return;
    const at = rack.findIndex((r) => r.slug === route.piece);
    if (route.piece && at >= 0) scene.current.focus(at);
    scene.current.open(Boolean(route.piece));
  }, [ready, route.piece, rack]);

  const step = useCallback(
    (by: number) => {
      const next = Math.min(rack.length - 1, Math.max(0, index + by));
      scene.current?.focus(next);
      if (flat) setIndex(next);
    },
    [index, rack.length, flat],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && route.category) go(route.piece ? route.category : "");
      if (route.piece) return;
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [route, step, go]);

  const piece = PIECES.find((p) => p.slug === route.piece);
  const colours = piece ? PIECES.filter((p) => p.category === piece.category && p.name === piece.name) : [];
  return (
    <main className="closet">
      {piece && <div className="frame" />}
      <canvas ref={canvas} className="rail" aria-hidden="true" hidden={flat} />
      {flat && shown && <img className="flat-piece" src={imageOf(piece?.slug ?? shown.art, "front")} alt="" />}
      <header className="closet-head">
        <Link href="/" className="emblem" aria-label="Back to the entrance" />
        <nav aria-label="Site">
          {SECTIONS.map((s) =>
            s.slug === "shop" ? (
              <button key={s.slug} type="button" aria-current="page" onClick={() => go("")}>
                {s.label}
              </button>
            ) : (
              <Link key={s.slug} href={`/${s.slug}`}>
                {s.label}
              </Link>
            ),
          )}
        </nav>
      </header>

      {piece ? (
        <>
          <button type="button" className="back" onClick={() => go(piece.category)}>
            Back to {category?.label.toLowerCase()}
          </button>
          {!flat && viewsOf(piece.slug).length > 1 && (
            <div className="views">
              {viewsOf(piece.slug).map((view) => (
                <button key={view} type="button" aria-label={`See the ${view}`} onClick={() => scene.current?.show(view)}>
                  <img src={imageOf(piece.slug, view)} alt="" />
                </button>
              ))}
            </div>
          )}
          <section className="piece">
            <h1>{piece.name}</h1>
            <p>{piece.colour}</p>
            {colours.length > 1 && (
              <div className="colours" role="group" aria-label="Colours">
                {colours.map((c) => (
                  <button key={c.slug} type="button" aria-label={c.colour} aria-pressed={c === piece} onClick={() => go(c.slug)}>
                    <img src={imageOf(c.slug, "front")} alt="" />
                  </button>
                ))}
              </div>
            )}
            <p className="pending">Price and sizes coming soon.</p>
            <p className="hint">Drag the piece to spin it.</p>
          </section>
        </>
      ) : (
        <>
          <div className="closet-title">
            <h1>{category?.label ?? "Shop"}</h1>
            {category && (
              <button type="button" onClick={() => go("")}>
                All closets
              </button>
            )}
          </div>
          {shown && (
            <section className="tag">
              <button type="button" className="arrow" onClick={() => step(-1)} disabled={index <= 0} aria-label="Previous">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg>
              </button>
              <div aria-live="polite">
                <h2>{shown.title}</h2>
                <p>{shown.note}</p>
                <button type="button" className="action" onClick={() => go(shown.slug)}>
                  {category ? "Take a look" : "Open closet"}
                </button>
              </div>
              <button type="button" className="arrow" onClick={() => step(1)} disabled={index >= rack.length - 1} aria-label="Next">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 4 8 8-8 8" /></svg>
              </button>
            </section>
          )}
          <nav className="closets" aria-label="Closets">
            {CATEGORIES.map((c) => (
              <button key={c.slug} type="button" aria-current={c.slug === route.category || undefined} onClick={() => go(c.slug)}>
                {c.label}
              </button>
            ))}
          </nav>
        </>
      )}
    </main>
  );
}
