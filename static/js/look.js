// The Customise page: the vendor's shop redraws itself while they change things.
// The server draws it (shop_preview). New photos aren't sent until they save, so we slot those in here.
{
  const form = document.getElementById("look");
  const frame = document.getElementById("frame");
  const glass = document.getElementById("glass");
  const swatches = document.getElementById("swatches");
  const photos = {};
  let timer, scroll = 0, changed = false;

  const redraw = () => {
    const settings = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      if (typeof value === "string" && name !== "csrfmiddlewaretoken") settings.set(name, value);
    }
    if (photos.cover) settings.set("new_cover", "1");
    scroll = frame.contentWindow.scrollY;
    // replace() keeps every small change out of the Back button.
    frame.contentWindow.location.replace(`${frame.getAttribute("src")}?${settings}`);
  };

  frame.addEventListener("load", () => {
    const page = frame.contentDocument;
    const cover = page.querySelector(".cover figure img");
    if (photos.cover && cover) cover.src = photos.cover;
    if (photos.logo) {
      const logo = page.createElement("img");
      logo.src = photos.logo;
      page.querySelector(".shop-name").replaceChildren(logo);
      const round = page.querySelector(".idcard-logo");
      if (round) {
        round.classList.add("has-logo");
        round.replaceChildren(logo.cloneNode());
      }
    }
    frame.contentWindow.scrollTo(0, scroll);
  });

  const markColour = () => {
    for (const each of swatches.children) each.setAttribute("aria-pressed", each.dataset.colour === form.colour.value);
  };

  form.addEventListener("input", (event) => {
    const { name, type, files } = event.target;
    if (type === "file") {
      if (photos[name]) URL.revokeObjectURL(photos[name]);
      photos[name] = files[0] ? URL.createObjectURL(files[0]) : "";
    }
    changed = true;
    document.getElementById("unsaved").hidden = false;
    markColour();
    clearTimeout(timer);
    timer = setTimeout(redraw, 350);
  });
  form.addEventListener("submit", () => { changed = false; });
  addEventListener("beforeunload", (event) => { if (changed) event.preventDefault(); });

  swatches.hidden = false;
  markColour();
  swatches.addEventListener("click", (event) => {
    if (!event.target.dataset.colour) return;
    form.colour.value = event.target.dataset.colour;
    form.colour.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // "Computer" draws the shop at a computer's width and shrinks it to fit.
  const sizes = document.querySelector(".sizes2");
  const fit = () => {
    const wide = sizes.querySelector("[data-size=wide]").getAttribute("aria-pressed") === "true" && sizes.offsetParent;
    glass.classList.toggle("wide", Boolean(wide));
    const scale = wide ? glass.clientWidth / 1280 : 1;
    frame.style.cssText = wide ? `width: 1280px; height: ${glass.clientHeight / scale}px; transform: scale(${scale})` : "";
  };
  sizes.hidden = false;
  sizes.addEventListener("click", (event) => {
    if (!event.target.dataset.size) return;
    for (const each of sizes.children) each.setAttribute("aria-pressed", each === event.target);
    fit();
  });
  addEventListener("resize", fit);
}
