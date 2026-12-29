// The front page: pause the moving shops, and try an order.
{
  const reel = document.getElementById("reel");
  const pause = document.getElementById("pause");
  pause.hidden = matchMedia("(prefers-reduced-motion: reduce)").matches;
  pause.addEventListener("click", () => {
    pause.textContent = reel.classList.toggle("still") ? "Play" : "Pause";
  });

  const form = document.getElementById("try");
  const waiting = document.getElementById("waiting");
  const order = document.querySelector("#arrived > div");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    event.stopPropagation(); // Nothing is sent, so no loading animation.
    document.getElementById("chosen").textContent = new FormData(form).get("size");
    waiting.hidden = true;
    order.hidden = false;
    order.scrollIntoView({ block: "nearest" });
  });
  form.addEventListener("reset", () => {
    waiting.hidden = false;
    order.hidden = true;
  });
}
