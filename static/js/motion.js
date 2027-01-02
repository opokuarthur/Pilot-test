// Movement on the front page. Every part already shows without it.
// Phones and wide screens both follow one order through the opening, each laid out for its own shape. That needs
// GSAP (46 KB). People saving data, and very short screens, get light entrances without it.
{
  const { gsap: gsapFile, scroll: scrollFile } = document.currentScript.dataset;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const wide = matchMedia("(min-width: 1000px) and (min-height: 600px)");
  const upright = () => innerWidth < 1000 && innerHeight >= 520 && innerHeight > innerWidth;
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
    arrive(".rack-items button", 50, .07);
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

  // The story without the library: each picture arrives under its words.
  const stacked = () => {
    arrive("#snap", 60);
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

  const beat = (number) => `.beat[data-beat="${number}"]`;

  // A stitched line for each app, and the dot that runs along the first. Each is hidden until its mask is drawn.
  const thread = (threads, many) => {
    threads.innerHTML = `${Array.from({ length: many }, (_, index) => `<g><mask id="t${index}" maskUnits="userSpaceOnUse" x="0" y="0" width="4000" height="3000"><path pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></mask><path mask="url(#t${index})"/></g>`).join("")}<circle r="9" opacity="0"/>`;
    const dot = threads.querySelector("circle");
    const trip = { at: 0 };
    return {
      dot, trip, cuts: threads.querySelectorAll("mask path"),
      draw: (lines) => threads.querySelectorAll("g").forEach((group, index) => group.querySelectorAll("path").forEach((path) => path.setAttribute("d", lines[index]))),
      ride: () => {
        const path = threads.querySelector("g > path");
        const point = path.getPointAtLength(path.getTotalLength() * trip.at);
        dot.setAttribute("cx", point.x);
        dot.setAttribute("cy", point.y);
      },
    };
  };

  // Holds the opening still while it is scrolled through. Returns how to let go.
  const hold = (from) => {
    const opening = document.getElementById("opening");
    const story = document.getElementById("how");
    opening.classList.add("live");
    // "How it works" should land on the story, which now shares its place with the picture.
    const mark = document.createElement("span");
    mark.style.cssText = `position: absolute; top: ${from}vh;`;
    story.removeAttribute("id");
    delete story.dataset.ground; // The header follows the picture instead.
    mark.id = "how";
    opening.append(mark);
    return () => {
      opening.classList.remove("live");
      opening.querySelector(".stage").removeAttribute("style");
      delete opening.dataset.now;
      mark.remove();
      story.id = "how";
      story.dataset.ground = "deep";
      document.getElementById("threads").replaceChildren();
      document.getElementById("keeps").textContent = cedis(160);
      document.dispatchEvent(new Event("ground"));
    };
  };

  // The first half, the same for both shapes. The photo shrinks into a post with a link on it. Someone taps the link, and
  // the post becomes the shop page. "screen" and "slot" say where those two are in the stage.
  const open = (line, { screen, slot, middle, leave, inn, out }) => {
    const scene = document.getElementById("scene");
    const who = document.getElementById("who");
    const cut = (to, round) => `inset(${to.top}px ${scene.offsetWidth - to.left - to.width}px ${scene.offsetHeight - to.top - to.height}px ${to.left}px round ${round}px)`;
    const dress = (to, width, top) => ({ scale: width / who.offsetWidth, x: to.left + (to.width - width) / 2 - who.offsetLeft, y: to.top + to.height * top - who.offsetTop });
    const posted = () => dress(screen(), screen().width * .96, .15);
    const shown = () => dress(slot(), Math.min(slot().width * .74, slot().height / 1.1), .05);
    const move = (to) => ({ x: () => to().x, y: () => to().y, scale: () => to().scale, xPercent: 0, ease: "power2.inOut" });

    gsap.set("#size-m i", { opacity: 0 });
    gsap.set("#snap", { autoAlpha: 0 });
    gsap.set("#sticker", { autoAlpha: 0, scale: .6 });
    gsap.set("#sticker i", { autoAlpha: 0, scale: .2 });
    gsap.set(who, { transformOrigin: "0 0" });
    line
      .to("#chip, #stitch", { autoAlpha: 0, y: -leave * .6, duration: 4 }, 0)
      .to("#say", { autoAlpha: 0, y: -leave, duration: 6 }, 0)
      .to("#headline", { yPercent: -45, autoAlpha: 0, duration: 11, ease: "power1.in" }, 1)
      .fromTo(scene, { clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: () => cut(screen(), 33), duration: 19, ease: "power2.inOut" }, 0)
      .fromTo(who, { x: 0, y: 0, scale: 1, xPercent: middle }, { ...move(posted), duration: 19 }, 0)
      // 1. The post, its link, and a tap.
      .to("#snap", { autoAlpha: 1, duration: 2 }, 18)
      .to(beat(1), inn, 16)
      .to("#sticker", { autoAlpha: 1, scale: 1, duration: 3, ease: "back.out(1.8)" }, 21)
      .set("#sticker i", { autoAlpha: 1 }, 30)
      .to("#sticker", { scale: .93, duration: 1 }, 30)
      .to("#sticker", { scale: 1, duration: 1 }, 31)
      .to("#sticker i", { scale: 1, autoAlpha: 0, duration: 3, ease: "power2.out" }, 30.5)
      .to(beat(1), out, 32)
      // 2. The shop page opens. A size, the button, and the order arrives.
      .to("#snap", { autoAlpha: 0, duration: 2 }, 33)
      .to(scene, { clipPath: () => cut(slot(), 0), duration: 6, ease: "power2.inOut" }, 33)
      .to(who, { ...move(shown), duration: 6 }, 33)
      .to(beat(2), inn, 36)
      .to("#size-m i", { opacity: 1, duration: 1 }, 42)
      .to("#press", { scale: .94, duration: 1 }, 45)
      .to("#press", { scale: 1, duration: 1.5 }, 46)
      .to(beat(2), out, 59);
  };

  const follow = (onRefreshInit, dark) => {
    const opening = document.getElementById("opening");
    return {
      trigger: opening, start: "top top", end: "bottom bottom", scrub: .5, invalidateOnRefresh: true, onRefreshInit,
      onUpdate: ({ progress }) => {
        const now = progress > dark ? "deep" : "gold";
        if (opening.dataset.now !== now) { opening.dataset.now = now; document.dispatchEvent(new Event("ground")); }
      },
    };
  };

  // The opening on a phone: words at the top, the phone under them, and everything else comes up from below.
  const pocket = () => {
    const letGo = hold(105);
    const stage = document.querySelector("#opening .stage");
    const device = document.getElementById("device");
    const slot = document.getElementById("slot");
    const scene = document.getElementById("scene");
    const list = document.getElementById("taps");
    const threads = document.getElementById("threads");
    const taps = [...list.children];
    const { cuts, dot, trip, draw, ride } = thread(threads, taps.length);

    // Where something sits in the stage, whatever movement is on it at the moment.
    const spot = (part) => {
      let left = 0, top = 0;
      for (let at = part; at && at !== stage; at = at.offsetParent) { left += at.offsetLeft; top += at.offsetTop; }
      return { left, top, width: part.offsetWidth, height: part.offsetHeight };
    };
    const down = () => list.offsetHeight + 66; // The phone makes this much room for the links.
    const fit = () => {
      const words = Math.max(...find(".beat").map((each) => each.offsetHeight));
      stage.style.setProperty("--fold", `${Math.round(words) + 90}px`);
      stage.style.setProperty("--tall", `${device.offsetHeight}px`);
      const phone = spot(device);
      draw(taps.map((tap, index) => {
        const from = spot(tap);
        const x0 = from.left + from.width / 2, y0 = from.top + from.height + 4;
        const x1 = phone.left + phone.width / 2 + (index - 1.5) * 16, y1 = phone.top + down() + 4;
        return `M${x0} ${y0}C${x0} ${y0 + 34} ${x1} ${y1 - 40} ${x1} ${y1}`;
      }));
    };
    fit();
    const money = { at: 0 };
    const keeps = document.getElementById("keeps");
    const inn = { autoAlpha: 1, y: 0, duration: 5, ease: "power3.out" };
    const out = { autoAlpha: 0, y: -24, duration: 3, ease: "power2.in" };
    const below = () => stage.offsetHeight * .7;

    gsap.set(".beat", { autoAlpha: 0, y: 32 });
    gsap.set("#taps li", { autoAlpha: 0, y: 30 });
    gsap.set("#slip, #kept", { y: below });
    gsap.set(".story .eg", { autoAlpha: 0 });

    const line = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: follow(fit, .065) });
    const screen = () => { const all = spot(device); return { left: all.left + 9, top: all.top + 9, width: all.width - 18, height: all.height - 18 }; };
    open(line, { screen, slot: () => spot(slot), middle: 0, leave: 40, inn, out });
    line
      .to(".story .eg", { autoAlpha: 1, duration: 2 }, 17)
      .to("#slip", { y: 0, duration: 7, ease: "power3.out" }, 46.5)
      .to("#slip", { y: below, duration: 4, ease: "power2.in" }, 59)
      // 3. The phone steps down, the links are sewn to it, and one of them is used.
      .to([device, scene], { y: down, duration: 5, ease: "power2.inOut" }, 60)
      .to(beat(3), inn, 62)
      .to("#taps li", { autoAlpha: 1, y: 0, duration: 4, stagger: { amount: 3, ease: "power1.out" }, ease: "power3.out" }, 63)
      .to(cuts, { attr: { "stroke-dashoffset": 0 }, duration: 4, stagger: .7, ease: "power1.inOut" }, 67)
      .set(dot, { opacity: 1 }, 73)
      .to(trip, { at: 1, duration: 4, ease: "power2.inOut", onUpdate: ride }, 73)
      .set(dot, { opacity: 0 }, 77)
      .to(beat(3), out, 79)
      .to("#taps li", { autoAlpha: 0, y: -16, duration: 3 }, 79)
      .to(threads, { autoAlpha: 0, duration: 2 }, 79)
      .to([device, scene], { y: 0, duration: 4, ease: "power2.inOut" }, 80)
      // 4. The profit.
      .to("#kept", { y: 0, duration: 6, ease: "power3.out" }, 82)
      .to(beat(4), inn, 83)
      .fromTo(money, { at: 0 }, { at: 160, duration: 7, ease: "power2.out", onUpdate: () => { keeps.textContent = cedis(money.at); } }, 84)
      .to({}, { duration: 8 }, 92);
    return letGo;
  };

  // The opening on a wide screen: the photo shrinks into the phone, then one order is followed to the end.
  const held = () => {
    gsap.registerPlugin(ScrollTrigger);
    const opening = document.getElementById("opening");
    const stage = opening.querySelector(".stage");
    const slot = document.getElementById("slot");
    const threads = document.getElementById("threads");

    // Turned on its side, a phone is too short for this. The width says so, and the keyboard never changes the width.
    if (upright()) gsap.matchMedia().add(`(max-width: ${Math.min(999, innerWidth + 60)}px) and (prefers-reduced-motion: no-preference)`, pocket);

    gsap.matchMedia().add("(min-width: 1000px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)", () => {
      const letGo = hold(135);

      // Where the photo ends up, measured again whenever the window changes.
      const device = document.getElementById("device");
      const place = (part, edge = 0) => {
        const a = stage.getBoundingClientRect();
        const b = part.getBoundingClientRect();
        return { top: b.top - a.top + edge, left: b.left - a.left + edge, width: b.width - edge * 2, height: b.height - edge * 2 };
      };

      // A stitched line from each app to the phone.
      const taps = [...document.querySelectorAll("#taps li")];
      const { cuts, dot, trip, draw, ride } = thread(threads, taps.length);
      const sew = () => {
        const a = stage.getBoundingClientRect();
        const b = device.getBoundingClientRect();
        stage.style.setProperty("--tall", `${device.offsetHeight}px`);
        const x1 = b.right - a.left + 6;
        const y1 = b.top - a.top + b.height * .42;
        draw(taps.map((tap) => {
          const r = tap.getBoundingClientRect();
          const x0 = r.left - a.left - 6;
          const y0 = r.top - a.top + r.height / 2;
          return `M${x0} ${y0}C${x0 - 70} ${y0} ${x1 + 70} ${y1} ${x1} ${y1}`;
        }));
      };
      sew();
      const money = { at: 0 };
      const keeps = document.getElementById("keeps");
      const inn = { autoAlpha: 1, y: 0, duration: 6, ease: "power3.out" };
      const out = { autoAlpha: 0, y: -40, duration: 4, ease: "power2.in" };

      gsap.set(".beat", { autoAlpha: 0, yPercent: -50, y: 50 });
      gsap.set("#taps li", { autoAlpha: 0, x: 50 });
      gsap.set("#slip", { autoAlpha: 0, x: -150, scale: .9 });
      gsap.set("#kept", { autoAlpha: 0, clipPath: "inset(0 0 100% 0)" });

      const line = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: follow(sew, .075) });
      open(line, { screen: () => place(device, 9), slot: () => place(slot), middle: -50, leave: 50, inn, out });
      line
        .to("#slip", { autoAlpha: 1, x: 0, scale: 1, duration: 7, ease: "power3.out" }, 46.5)
        .to("#slip", { autoAlpha: 0, y: -40, duration: 4, ease: "power2.in" }, 59)
        // 3. The links: they come in, they are sewn to the phone, and one of them is used.
        .to(beat(3), inn, 62)
        .to("#taps li", { autoAlpha: 1, x: 0, duration: 4, stagger: { amount: 3, ease: "power1.out" }, ease: "power3.out" }, 63)
        .to(cuts, { attr: { "stroke-dashoffset": 0 }, duration: 5, stagger: .8, ease: "power1.inOut" }, 67)
        .set(dot, { opacity: 1 }, 74)
        .to(trip, { at: 1, duration: 4, ease: "power2.inOut", onUpdate: ride }, 74)
        .set(dot, { opacity: 0 }, 78)
        .to(beat(3), out, 79)
        .to("#taps li", { autoAlpha: 0, x: 30, duration: 3 }, 79)
        .to(threads, { autoAlpha: 0, duration: 3 }, 79)
        // 4. The profit.
        .to(beat(4), inn, 82)
        .to("#kept", { autoAlpha: 1, clipPath: "inset(0 0 0% 0)", duration: 6, ease: "power3.out" }, 82)
        .fromTo(money, { at: 0 }, { at: 160, duration: 8, ease: "power2.out", onUpdate: () => { keeps.textContent = cedis(money.at); } }, 84)
        .to({}, { duration: 8 }, 92);

      return letGo;
    });

    gsap.matchMedia().add({ big: "(min-width: 1000px) and (prefers-reduced-motion: no-preference)", small: "(max-width: 999px) and (prefers-reduced-motion: no-preference)" }, ({ conditions: { big } }) => {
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
      gsap.from("#frame", { scale: big ? .86 : .9, y: big ? 90 : 60, ease: "none", scrollTrigger: scrub("#desk", "top 75%", "top 5%") });
      gsap.fromTo(".haggle-photo img", { yPercent: -7 }, { yPercent: 0, ease: "none", scrollTrigger: scrub("#haggle", "top bottom", "bottom top") });
      // On a phone the looks are swiped sideways, so that is where they come from.
      if (big) gsap.from("#fan", { rotation: -7, y: 120, ease: "none", scrollTrigger: scrub("#looks", "top 90%", "top 15%") });
      else gsap.from("#fan", { x: () => innerWidth * .6, ease: "power1.out", scrollTrigger: scrub("#fan", "top bottom", "top 45%") });
      if (!big) gsap.fromTo(".paid img", { scale: 1.14 }, { scale: 1, ease: "none", scrollTrigger: scrub("#paid", "top bottom", "top 10%") });
      if (document.getElementById("last")) gsap.from(".last img", { scale: 1.16, ease: "none", scrollTrigger: scrub("#last", "top bottom", "bottom bottom") });
    });
    addEventListener("load", () => ScrollTrigger.refresh(), { once: true });
  };

  // People who asked for less movement get none of it. People saving data never download the library.
  if (!calm.matches) {
    light();
    let ready = false;
    const start = () => {
      if (ready || !(wide.matches || upright()) || calm.matches || navigator.connection?.saveData) return false;
      ready = true;
      const small = !wide.matches;
      fetchFile(gsapFile).then(() => fetchFile(scrollFile)).then(() => {
        // Nothing moves under someone who has already scrolled. On a slow phone they often have.
        const early = scrollY < innerHeight * (small ? .2 : .6);
        if (early || performance.getEntriesByType("navigation")[0]?.type !== "navigate") held();
        else if (small) stacked();
      }).catch(() => { if (small) stacked(); });
      return true;
    };
    if (!start() && !wide.matches) stacked();
    wide.addEventListener("change", start);
  }
}
