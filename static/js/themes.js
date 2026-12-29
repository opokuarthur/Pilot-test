// The Explore page: three sample shops that take turns. The theme page: computer or phone size.
{
  const stage = document.getElementById("stage");
  if (stage) {
    const slides = stage.querySelector(".slides");
    const dots = stage.querySelector(".dots");
    const pause = dots.querySelector(".pause");
    const names = [...dots.querySelectorAll("button:not(.pause)")];
    let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = () => Math.round(slides.scrollLeft / slides.clientWidth);
    const show = (index) => slides.scrollTo({ left: index * slides.clientWidth });
    const play = (on) => {
      playing = on;
      pause.textContent = on ? "Pause" : "Play";
    };
    dots.hidden = false;
    play(playing);
    names.forEach((name, index) => name.addEventListener("click", () => { play(false); show(index); }));
    pause.addEventListener("click", () => play(!playing));
    slides.addEventListener("scroll", () => names.forEach((name, index) => name.setAttribute("aria-pressed", index === now())));
    slides.addEventListener("touchstart", () => play(false), { passive: true });
    setInterval(() => {
      if (playing && !document.hidden && !stage.matches(":hover, :focus-within")) show((now() + 1) % names.length);
    }, 5000);
  }

  const demo = document.getElementById("demo");
  if (demo) {
    const sizes = demo.querySelector(".sizes2");
    sizes.hidden = false;
    sizes.addEventListener("click", (event) => {
      const size = event.target.dataset.size;
      if (!size) return;
      demo.classList.toggle("small", size === "phone");
      sizes.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", button === event.target));
    });
  }
}
