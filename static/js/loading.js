// Shows the "tap and buy" animation when the next page takes a while.
// A form can say what is happening: data-loading="Placing your order".
const loading = document.querySelector("#loading");
let waiting;

function show(words) {
  clearTimeout(waiting);
  // Quick pages arrive before this runs, so nothing flashes.
  waiting = setTimeout(() => {
    loading.querySelector("p").textContent = words || "Loading";
    loading.hidden = false;
    waiting = setTimeout(hide, 45000); // Never trap anyone if the page doesn't come.
  }, 400);
}

function hide() {
  clearTimeout(waiting);
  loading.hidden = true;
}

addEventListener("submit", (event) => {
  if (!event.defaultPrevented) show(event.target.dataset.loading);
});

addEventListener("click", (event) => {
  const link = event.target.closest("a[href]");
  if (!link || "download" in link.dataset) return; // A file arrives without a new page.
  if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const samePage = link.pathname === location.pathname && link.search === location.search && link.hash;
  if (link.origin === location.origin && !link.target && !samePage) show();
});

// Coming back with the Back button can bring the old page as it was.
addEventListener("pageshow", hide);
addEventListener("pagehide", hide);
