// The front page: pause the moving shops, and try an order.
{
  const reel = document.getElementById("reel");
  const pause = document.getElementById("pause");
  pause.hidden = matchMedia("(prefers-reduced-motion: reduce)").matches;
  pause.addEventListener("click", () => {
    pause.textContent = reel.classList.toggle("still") ? "Play" : "Pause";
  });

  // The seller's side: the three themes take turns until someone picks one.
  const looks = [...document.querySelectorAll("#build .look")];
  const pick = document.getElementById("pick");
  const hold = document.getElementById("hold");
  const names = [...pick.children];
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = (index) => {
    looks.forEach((look, place) => look.classList.toggle("on", place === index));
    names.forEach((name, place) => name.setAttribute("aria-pressed", place === index));
    document.dispatchEvent(new CustomEvent("look", { detail: looks[index] }));
  };
  const play = (on) => {
    playing = on;
    hold.textContent = on ? "Pause" : "Play";
  };
  pick.hidden = hold.hidden = false;
  play(playing);
  names.forEach((name, index) => name.addEventListener("click", () => { play(false); show(index); }));
  hold.addEventListener("click", () => play(!playing));
  setInterval(() => {
    if (playing && !document.hidden && !document.querySelector("#build:hover, #build:focus-within")) {
      show((looks.findIndex((look) => look.classList.contains("on")) + 1) % looks.length);
    }
  }, 4000);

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
    document.dispatchEvent(new Event("ordered"));
  });
  form.addEventListener("reset", () => {
    waiting.hidden = false;
    order.hidden = true;
  });
}
