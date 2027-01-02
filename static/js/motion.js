// Movement on the front page. Every part already shows without it.
// Phones get light entrances with no library. Wide screens also download GSAP for the held opening.
{
  const { gsap: gsapFile, scroll: scrollFile } = document.currentScript.dataset;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 1000px) and (min-height: 600px)");
  const find = (query) => [...document.querySelectorAll(query)];
  const cedis = (amount) => `GH₵${Math.round(amount).toLocaleString("en")}`;

  // Something arrives once, and only if the visitor hasn't reached it yet.
  const seen = new IntersectionObserver((entries) => entries.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    seen.unobserve(target);
    target.classList.add("in");
    target.classList.remove("wait");
    target.addEventListener("transitionend", () => target.classList.remove("in"), { once: true });
    target.dispatchEvent(new Event("arrived"));
  }), { rootMargin: "0px 0px -10% 0px" });
  const arrive = (query, rise = 28, step = 0) => find(query).forEach((part, place) => {
    if (part.getBoundingClientRect().top < innerHeight) return;
    part.style.setProperty("--rise", `${rise}px`);
    part.style.setProperty("--late", `${place * step}s`);
    part.classList.add("wait");
    seen.observe(part);
  });

  const count = (place, to, time = 800) => {
    const began = performance.now();
    const tick = (now) => {
      const at = Math.min(1, (now - began) / time);
      place.textContent = cedis(to * (1 - (1 - at) ** 4));
      if (at < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  // Each part of the page arrives in its own way, so no two sections feel the same.
  const light = () => {
    const board = document.getElementById("board");
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      setTimeout(() => document.dispatchEvent(new Event("rank")), 1100);
    }, { threshold: .55 });
    watch.observe(board);
    arrive(".tiles4 article", 44, .06);
    arrive(".paid > div", 60);
    arrive(".deal-card", 36);

    document.addEventListener("screen", ({ detail }) => {
      if (calm.matches) return;
      detail.querySelector("img").animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0)" }], { duration: 520, easing: "cubic-bezier(.77, 0, .175, 1)" });
      detail.querySelector("figcaption").animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], { duration: 400, delay: 260, easing: "cubic-bezier(.23, 1, .32, 1)", fill: "backwards" });
    });
    document.addEventListener("sold", ({ detail }) => {
      if (calm.matches) return;
      detail.getAnimations().forEach((each) => each.cancel());
      detail.animate([{ rotate: "0deg" }, { rotate: "5deg" }, { rotate: "-3.5deg" }, { rotate: "1.5deg" }, { rotate: "0deg" }], { duration: 620, easing: "ease-out" });
    });
  };

  // The story on a phone: each picture arrives under its words.
  const stacked = () => {
    arrive("#device", 60);
    arrive("#taps li", 20, .07);
    arrive("#slip", 44);
    arrive("#kept", 44);
    document.getElementById("kept").addEventListener("arrived", () => count(document.getElementById("keeps"), 160), { once: true });
  };

  const fetchFile = (file) => new Promise((done, fail) => {
    const script = document.createElement("script");
    Object.assign(script, { src: file, onload: done, onerror: fail });
    document.head.append(script);
  });

  // The opening on a wide screen: the photo shrinks into the phone, then one order is followed to the end.
  const held = () => {
    gsap.registerPlugin(ScrollTrigger);
    const opening = document.getElementById("opening");
    const stage = opening.querySelector(".stage");
    const scene = document.getElementById("scene");
    const who = document.getElementById("who");
    const slot = document.getElementById("slot");
    const threads = document.getElementById("threads");
    const story = document.getElementById("how");

    gsap.matchMedia().add("(min-width: 1000px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)", () => {
      opening.classList.add("live");
      // "How it works" should land on the story, which now shares its place with the picture.
      const mark = document.createElement("span");
      mark.style.cssText = "position: absolute; top: 135vh;";
      story.removeAttribute("id");
      delete story.dataset.ground; // The header follows the picture instead.
      mark.id = "how";
      opening.append(mark);

      // Where the photo ends up, measured again whenever the window changes.
      const place = () => {
        const a = stage.getBoundingClientRect();
        const b = slot.getBoundingClientRect();
        return { top: b.top - a.top, left: b.left - a.left, right: a.right - b.right, bottom: a.bottom - b.bottom, width: b.width, height: b.height };
      };
      const size = () => {
        const to = place();
        const wide = who.offsetWidth;
        const scale = (to.width * .74) / wide;
        return { scale, x: to.left + to.width / 2 - (wide * scale) / 2 - who.offsetLeft, y: to.top + to.height * .05 - who.offsetTop };
      };

      // A stitched line from each app to the phone.
      const taps = [...document.querySelectorAll("#taps li")];
      const sew = () => {
        const a = stage.getBoundingClientRect();
        const b = document.getElementById("device").getBoundingClientRect();
        const x1 = b.right - a.left + 6;
        const y1 = b.top - a.top + b.height * .42;
        const lines = taps.map((tap) => {
          const r = tap.getBoundingClientRect();
          const x0 = r.left - a.left - 6;
          const y0 = r.top - a.top + r.height / 2;
          return `M${x0} ${y0}C${x0 - 70} ${y0} ${x1 + 70} ${y1} ${x1} ${y1}`;
        });
        threads.querySelectorAll("g").forEach((group, index) => group.querySelectorAll("path").forEach((path) => path.setAttribute("d", lines[index])));
      };
      threads.innerHTML = `${taps.map((_, index) => `<g><mask id="t${index}" maskUnits="userSpaceOnUse" x="0" y="0" width="4000" height="3000"><path pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></mask><path mask="url(#t${index})"/></g>`).join("")}<circle r="9" opacity="0"/>`;
      sew();
      const cuts = threads.querySelectorAll("mask path");
      const dot = threads.querySelector("circle");
      const trip = { at: 0 };
      const ride = () => {
        const path = threads.querySelectorAll("g > path")[1];
        const point = path.getPointAtLength(path.getTotalLength() * trip.at);
        dot.setAttribute("cx", point.x);
        dot.setAttribute("cy", point.y);
      };
      const money = { at: 0 };
      const keeps = document.getElementById("keeps");
      const beat = (number) => `.beat[data-beat="${number}"]`;
      const inn = { autoAlpha: 1, y: 0, duration: 6, ease: "power3.out" };
      const out = { autoAlpha: 0, y: -40, duration: 4, ease: "power2.in" };

      gsap.set(".beat", { autoAlpha: 0, yPercent: -50, y: 50 });
      gsap.set("#taps li", { autoAlpha: 0, x: 50 });
      gsap.set("#slip", { autoAlpha: 0, x: -150, scale: .9 });
      gsap.set("#kept", { autoAlpha: 0, clipPath: "inset(0 0 100% 0)" });
      gsap.set("#size-m i", { opacity: 0 });
      gsap.set(who, { xPercent: -50, x: 0, transformOrigin: "0 0" });

      const line = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: opening, start: "top top", end: "bottom bottom", scrub: .5, invalidateOnRefresh: true,
          onRefreshInit: sew,
          onUpdate: ({ progress }) => {
            const now = progress > .075 ? "deep" : "gold";
            if (opening.dataset.now !== now) { opening.dataset.now = now; document.dispatchEvent(new Event("ground")); }
          },
        },
      });
      line
        // The headline lets go, and the wall closes in on the dress.
        .to("#chip, #stitch", { autoAlpha: 0, y: -30, duration: 5 }, 0)
        .to("#say", { autoAlpha: 0, y: -50, duration: 6 }, 0)
        .to("#headline", { yPercent: -45, autoAlpha: 0, duration: 12, ease: "power1.in" }, 1)
        .fromTo(scene, { clipPath: "inset(0px 0px 0px 0px)" }, { clipPath: () => { const to = place(); return `inset(${to.top}px ${to.right}px ${to.bottom}px ${to.left}px)`; }, duration: 22, ease: "power2.inOut" }, 0)
        .fromTo(who, { x: 0, y: 0, scale: 1, xPercent: -50 }, { x: () => size().x, y: () => size().y, scale: () => size().scale, xPercent: 0, duration: 22, ease: "power2.inOut" }, 0)
        // 1. The page.
        .to(beat(1), inn, 18)
        .to(beat(1), out, 33)
        // 2. The links: they come in, they are sewn to the phone, and one of them is used.
        .to(beat(2), inn, 36)
        .to("#taps li", { autoAlpha: 1, x: 0, duration: 5, stagger: { amount: 4, ease: "power1.out" }, ease: "power3.out" }, 37)
        .to(cuts, { attr: { "stroke-dashoffset": 0 }, duration: 6, stagger: 1, ease: "power1.inOut" }, 42)
        .set(dot, { opacity: 1 }, 50)
        .to(trip, { at: 1, duration: 5, ease: "power2.inOut", onUpdate: ride }, 50)
        .set(dot, { opacity: 0 }, 55)
        .to("#size-m i", { opacity: 1, duration: 1 }, 56)
        .to(beat(2), out, 57)
        .to("#taps li", { autoAlpha: 0, x: 30, duration: 3 }, 57)
        .to(threads, { autoAlpha: 0, duration: 3 }, 57)
        // 3. The button is pressed, and the order leaves the phone.
        .to("#press", { scale: .94, duration: 1 }, 60)
        .to("#press", { scale: 1, duration: 1.5 }, 61)
        .to("#slip", { autoAlpha: 1, x: 0, scale: 1, duration: 7, ease: "power3.out" }, 61.5)
        .to(beat(3), inn, 60)
        .to(beat(3), out, 77)
        // 4. The profit.
        .to(beat(4), inn, 80)
        .to("#kept", { autoAlpha: 1, clipPath: "inset(0 0 0% 0)", duration: 6, ease: "power3.out" }, 80)
        .fromTo(money, { at: 0 }, { at: 160, duration: 9, ease: "power2.out", onUpdate: () => { keeps.textContent = cedis(money.at); } }, 82)
        .to({}, { duration: 9 }, 91);

      return () => {
        opening.classList.remove("live");
        delete opening.dataset.now;
        mark.remove();
        story.id = "how";
        story.dataset.ground = "deep";
        threads.replaceChildren();
        keeps.textContent = cedis(160);
        document.dispatchEvent(new Event("ground"));
      };
    });

    gsap.matchMedia().add("(min-width: 1000px) and (prefers-reduced-motion: no-preference)", () => {
      const scrub = (trigger, start, end) => ({ trigger, start, end, scrub: .4 });
      // The statement darkens word by word, at reading pace.
      const statement = document.getElementById("statement");
      if (!statement.querySelector(".w")) {
        const split = (node) => [...node.childNodes].forEach((child) => {
          if (child.nodeType !== 3) { split(child); return; }
          child.replaceWith(...child.textContent.split(/(\s+)/).map((word) => {
            if (!word.trim()) return word;
            const span = document.createElement("span");
            span.className = "w";
            span.textContent = word;
            return span;
          }));
        });
        split(statement);
      }
      gsap.fromTo("#statement .w", { "--on": .22 }, { "--on": 1, stagger: .1, duration: .3, ease: "none", scrollTrigger: scrub(statement, "top 82%", "bottom 48%") });
      gsap.from("#frame", { scale: .86, y: 90, ease: "none", scrollTrigger: scrub("#desk", "top 75%", "top 5%") });
      gsap.fromTo(".haggle-photo img", { yPercent: -7 }, { yPercent: 0, ease: "none", scrollTrigger: scrub("#haggle", "top bottom", "bottom top") });
      gsap.from("#fan", { "--open": 0, rotation: -7, y: 120, ease: "none", scrollTrigger: scrub("#looks", "top 90%", "top 15%") });
      if (document.getElementById("last")) gsap.from(".last img", { scale: 1.16, ease: "none", scrollTrigger: scrub("#last", "top bottom", "bottom bottom") });
    });
    addEventListener("load", () => ScrollTrigger.refresh(), { once: true });
  };

  // People who asked for less movement get none of it. People saving data never download the library.
  if (!calm.matches) {
    light();
    let ready = false;
    const start = () => {
      if (ready || !wide.matches || calm.matches || navigator.connection?.saveData) return;
      ready = true;
      // Nothing moves under someone who has already scrolled.
      fetchFile(gsapFile).then(() => fetchFile(scrollFile)).then(() => {
        if (scrollY < innerHeight * .6 || performance.getEntriesByType("navigation")[0]?.type !== "navigate") held();
      }).catch(() => {});
    };
    if (wide.matches) start(); else stacked();
    wide.addEventListener("change", start);
  }
}
