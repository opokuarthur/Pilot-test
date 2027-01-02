// The front page: everything a visitor can use. It needs no library, and movement is in motion.js.
{
  const front = document.querySelector(".front");
  const cedis = (amount) => `GH₵${amount.toLocaleString("en")}`;
  const press = (group, chosen) => [...group.children].forEach((button) => button.setAttribute("aria-pressed", button === chosen));
  front.classList.add("js");

  // The header takes the colour of whatever is under it.
  const top = front.querySelector(".top");
  const opening = document.getElementById("opening");
  front.querySelector(".bottom").dataset.ground = "deep";
  let last = 0;
  const colour = () => {
    const under = [...front.querySelectorAll("[data-ground]")].findLast((part) => part.getBoundingClientRect().top <= 40) || opening;
    const ground = under.dataset.now || under.dataset.ground;
    // See-through over the picture, and solid as soon as words start to pass under it.
    const held = opening.classList.contains("live") && opening.getBoundingClientRect().bottom >= innerHeight - 1;
    top.className = `top on-${ground}${held || scrollY < 24 ? " clear" : ""}`;
    last = 0;
  };
  const ask = () => { last ||= requestAnimationFrame(colour); };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  document.addEventListener("ground", ask);
  colour();

  // Rank the apps by views, orders or sales.
  const ranks = document.getElementById("ranks");
  const toggle = document.getElementById("toggle");
  const finding = document.getElementById("finding");
  const findings = {
    views: "Instagram gets the most views.",
    orders: "Snapchat views turn into orders about 4 times as often as Instagram views.",
    sales: "Snapchat also brings the most money, from about a third of the views.",
  };
  const rank = (by) => {
    const rows = [...ranks.children];
    const before = new Map(rows.map((row) => [row, row.offsetTop]));
    const most = Math.max(...rows.map((row) => Number(row.dataset[by])));
    rows.sort((a, b) => b.dataset[by] - a.dataset[by]).forEach((row, place) => {
      const value = Number(row.dataset[by]);
      ranks.append(row);
      row.classList.toggle("first", !place);
      row.firstElementChild.style.setProperty("--w", value / most);
      row.querySelector("output").textContent = by === "sales" ? cedis(value) : value.toLocaleString("en");
    });
    press(toggle, toggle.querySelector(`[data-by="${by}"]`));
    finding.textContent = findings[by];
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      rows.forEach((row) => {
        const moved = before.get(row) - row.offsetTop;
        if (moved) row.animate([{ transform: `translateY(${moved}px)` }, { transform: "none" }], { duration: 650, easing: "cubic-bezier(.77, 0, .175, 1)" });
      });
    }
  };
  let touched = false;
  toggle.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) { touched = true; rank(button.dataset.by); }
  });
  document.addEventListener("rank", () => { if (!touched) rank("orders"); });
  rank("views");

  // Pages of the dashboard.
  const screens = document.getElementById("screens");
  const figures = [...document.querySelectorAll("#frame figure")];
  screens.addEventListener("click", (event) => {
    const place = [...screens.children].indexOf(event.target.closest("button"));
    if (place < 0 || !figures[place].hidden) return;
    press(screens, screens.children[place]);
    figures.forEach((figure, index) => { figure.hidden = index !== place; });
    document.dispatchEvent(new CustomEvent("screen", { detail: figures[place] }));
  });

  // The three looks: the chosen one comes to the front.
  const looks = document.getElementById("looks");
  const names = document.getElementById("names");
  const phones = [...document.querySelectorAll("#fan a")];
  const wear = (place) => {
    press(names, names.children[place]);
    looks.dataset.look = names.children[place].dataset.look;
    phones.forEach((phone, index) => { phone.className = `place${(index - place + 3) % 3}`; });
  };
  names.addEventListener("click", (event) => {
    const place = [...names.children].indexOf(event.target.closest("button"));
    if (place < 0) return;
    wear(place);
    const fan = document.getElementById("fan");
    if (fan.scrollWidth > fan.clientWidth + 8) fan.scrollTo({ left: phones[place].offsetLeft - phones[0].offsetLeft, behavior: "smooth" });
  });
  // On a wide screen, a phone at the back comes forward first. The one in front opens its sample shop.
  document.getElementById("fan").addEventListener("click", (event) => {
    const place = phones.indexOf(event.target.closest("a"));
    if (place >= 0 && !phones[place].classList.contains("place0") && innerWidth >= 1000) { event.preventDefault(); wear(place); }
  });
  // On a phone, swiping chooses.
  let settle;
  document.getElementById("fan").addEventListener("scroll", ({ currentTarget }) => {
    if (innerWidth >= 1000) return;
    clearTimeout(settle);
    settle = setTimeout(() => wear(Math.min(2, Math.round(currentTarget.scrollLeft / (phones[0].offsetWidth + 14)))), 90);
  }, { passive: true });

  // The catalog: fill a basket, as a customer would.
  const rack = document.getElementById("rack");
  rack.addEventListener("click", (event) => {
    const item = event.target.closest("button");
    if (!item) return;
    item.setAttribute("aria-pressed", item.getAttribute("aria-pressed") !== "true");
    const chosen = [...rack.querySelectorAll('[aria-pressed="true"]')];
    const total = chosen.reduce((sum, each) => sum + Number(each.dataset.price), 0);
    document.getElementById("basket-count").textContent = chosen.length;
    document.getElementById("basket-sum").textContent = chosen.length ? `${chosen.length} item${chosen.length > 1 ? "s" : ""} in one order, ${cedis(total)}` : "Tap what you'd buy";
  });

  // Last price.
  const offer = document.getElementById("offer");
  const left = document.getElementById("left");
  const answer = () => {
    const make = offer.value - 410;
    document.getElementById("offered").textContent = cedis(Number(offer.value));
    offer.style.setProperty("--at", `${((offer.value - offer.min) / (offer.max - offer.min)) * 100}%`);
    offer.setAttribute("aria-valuetext", cedis(Number(offer.value)));
    left.classList.toggle("no", make <= 0);
    left.children[0].textContent = make < 0 ? "You would lose" : "You would still make";
    left.children[1].textContent = cedis(Math.abs(make));
  };
  offer.addEventListener("input", answer);
  answer();

  // Sell a size until it runs out. One more tap puts them back.
  document.getElementById("hang").querySelectorAll("button").forEach((size) => {
    const full = Number(size.dataset.left);
    const words = size.querySelector("small");
    const show = (count) => {
      size.dataset.left = count;
      size.className = count ? (count < 3 ? "few" : "") : "gone";
      words.textContent = count ? `${count} left` : "Sold out";
    };
    size.addEventListener("click", () => {
      const now = Number(size.dataset.left);
      show(now ? now - 1 : full);
      document.dispatchEvent(new CustomEvent("sold", { detail: size }));
    });
    show(full);
  });
}
