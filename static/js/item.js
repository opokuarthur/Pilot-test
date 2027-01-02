// The item page: say plainly when no size is chosen, and keep "Order now" within reach on a phone.
// Without this file the browser asks for the size itself, and the button stays where it is.
(() => {
  const form = document.getElementById("order");
  if (!form) return;
  const miss = document.getElementById("miss");
  const stick = document.getElementById("stick");
  const main = form.querySelector("[value=order]");

  if (miss) {
    form.noValidate = true;
    form.addEventListener("submit", (event) => {
      if (form.querySelector("[name=size]:checked")) return;
      event.preventDefault();
      event.stopImmediatePropagation(); // No loading picture: nothing is being sent.
      miss.hidden = false;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      miss.closest("fieldset").scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
      form.querySelector("[name=size]:enabled")?.focus({ preventScroll: true });
    }, true);
    form.addEventListener("change", () => { miss.hidden = true; });
  }

  // Shown whenever the real button is off the screen. Only phones have a place for it (themes.css).
  new IntersectionObserver(([seen]) => { stick.hidden = seen.isIntersecting; }).observe(main);
})();
