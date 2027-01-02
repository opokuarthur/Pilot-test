// Movement on the front page, made with GSAP. Everything already shows without it.
{
  const gsapFile = document.currentScript.dataset.gsap;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const start = () => {
    const ease = "power3.out";

    // GH₵3,120 counts up from GH₵0.
    const counting = new Map();
    const count = (place) => {
      const old = counting.get(place);
      if (old) old.progress(1);
      const words = place.textContent;
      const step = { at: 0 };
      const end = Number(words.replace(/\D/g, ""));
      counting.set(place, gsap.to(step, {
        at: end, duration: .9, ease,
        onUpdate: () => { place.textContent = words.replace(/[\d,]+/, Math.round(step.at).toLocaleString("en")); },
        onComplete: () => { place.textContent = words; counting.delete(place); },
      }));
    };
    const grow = (bars, from) => gsap.fromTo(bars, { ...from, transformOrigin: "left bottom" }, { scaleX: 1, scaleY: 1, duration: .6, ease, stagger: .05, overwrite: true, clearProps: "transform" });

    // At the top: an order arrives, then the profit goes up.
    const arrive = (look) => {
      if (calm.matches) return;
      gsap.fromTo(look.querySelector(".order"), { y: 28, scale: .94 }, { y: 0, scale: 1, duration: .6, ease: "back.out(1.6)", overwrite: true, clearProps: "transform" });
      grow(look.querySelectorAll(".ups i"), { scaleY: 0 });
      count(look.querySelector(".profit b"));
    };
    document.addEventListener("look", (event) => arrive(event.detail));
    // Only on a quick connection, so nobody sees it jump after they have started reading.
    if (performance.now() < 2500 && scrollY < 200) arrive(document.querySelector("#build .look.on"));

    // "Try it": the photo travels from the customer's phone to the seller's.
    const form = document.getElementById("try");
    const from = form.querySelector(".phone > img");
    const to = form.querySelector("#arrived .mini img");
    let trip;
    const land = () => { if (trip) trip.progress(1); };
    document.addEventListener("ordered", () => {
      land();
      if (calm.matches) return;
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const ghost = from.cloneNode();
      ghost.alt = "";
      Object.assign(ghost.style, {
        position: "absolute", zIndex: 5, pointerEvents: "none", objectFit: "cover", transformOrigin: "0 0", margin: 0,
        left: `${a.left + scrollX}px`, top: `${a.top + scrollY}px`, width: `${a.width}px`, height: `${a.height}px`,
      });
      document.body.append(ghost);
      const lines = form.querySelectorAll("#arrived dl > div");
      const tidy = () => { ghost.remove(); trip = null; };
      trip = gsap.timeline({ onComplete: tidy })
        .set(to, { opacity: 0 })
        .to(ghost, { x: b.left - a.left, y: b.top - a.top, scaleX: b.width / a.width, scaleY: b.height / a.height, duration: .7, ease: "power3.inOut" })
        .set(to, { clearProps: "opacity" })
        .set(ghost, { opacity: 0 })
        .from(lines, { y: 10, opacity: 0, duration: .35, ease, stagger: .08, clearProps: "transform,opacity" }, .45);
      count(form.querySelector("#arrived .keep dd"));
    });
    form.addEventListener("reset", land);

    // The sample cards count up once, as they come into view.
    const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      seen.unobserve(entry.target);
      if (calm.matches) return;
      entry.target.querySelectorAll(".line b").forEach(count);
      const bars = entry.target.querySelectorAll(".by-app i");
      if (bars.length) grow(bars, { scaleX: 0 });
    }), { rootMargin: "0px 0px -8% 0px" });
    document.querySelectorAll(".deep .paper").forEach((paper) => { if (paper.getBoundingClientRect().top > innerHeight) seen.observe(paper); });
  };

  // People who asked for less movement, or to save data, never download it.
  if (!calm.matches && !navigator.connection?.saveData) {
    const script = document.createElement("script");
    script.src = gsapFile;
    script.onload = start;
    document.head.append(script);
  }
}
