// Opening a shop, one step at a time. It's a single form, sent once at the end. Without this file, all the
// steps show at once and still work.
{
  const form = document.getElementById("setup");
  const stages = [...form.querySelectorAll(".stage")];
  const back = document.getElementById("back");
  const next = document.getElementById("next");
  const create = document.getElementById("create");
  const address = document.getElementById("address");
  const progress = document.createElement("div");
  const saved = `setup-${form.dataset.who}`;
  let step = 0, busy = false, typing, logo = "";

  // A row of bars, with the words for everyone.
  progress.className = "progress";
  progress.innerHTML = `<p class="small" aria-live="polite"></p><div aria-hidden="true">${"<i></i>".repeat(stages.length)}</div>`;
  form.before(progress);

  const go = (to, { focus = true } = {}) => {
    step = to;
    stages.forEach((stage, number) => { stage.hidden = number !== step; });
    const last = step === stages.length - 1;
    back.hidden = !step;
    next.hidden = last;
    create.hidden = !last;
    progress.querySelector("p").textContent = `Step ${step + 1} of ${stages.length}`;
    progress.querySelectorAll("i").forEach((bar, number) => bar.classList.toggle("on", number <= step));
    if (last) showShop();
    if (focus) {
      stages[step].querySelector("h2").focus({ preventScroll: true });
      progress.scrollIntoView({ block: "start" });
    }
    remember();
  };

  // The apps: a button for each, which opens the box for its link.
  const apps = form.querySelector(".apps");
  const use = (app, on) => {
    const way = form.querySelector(`[data-way="${app}"]`);
    apps.querySelector(`[data-app="${app}"]`).setAttribute("aria-pressed", on);
    way.hidden = !on;
    for (const box of way.querySelectorAll("input")) box.disabled = !on; // What's switched off isn't sent.
    return way;
  };
  apps.hidden = false;
  apps.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const on = button.getAttribute("aria-pressed") !== "true";
    const way = use(button.dataset.app, on);
    if (on) way.querySelector("input").focus();
    remember();
  });

  // Phones often reload this page while the vendor is in Instagram copying a link, so we keep what they typed.
  // It stays in this tab only, and never holds payment details.
  const remember = () => {
    const boxes = [...form.querySelectorAll("input")].filter((box) => box.name && !/^momo|^csrf/.test(box.name) && box.type !== "file" && !box.disabled);
    const values = boxes.map((box) => [box.name, box.type === "radio" || box.type === "checkbox" ? (box.checked ? box.value : null) : box.value]);
    const open = [...apps.querySelectorAll('[aria-pressed="true"]')].map((button) => button.dataset.app);
    try { sessionStorage.setItem(saved, JSON.stringify({ step, values, open })); } catch { /* Private browsing. */ }
  };
  const recall = () => {
    try { return JSON.parse(sessionStorage.getItem(saved)); } catch { return null; }
  };

  const draft = "returned" in form.dataset ? null : recall();
  if (draft) {
    for (const [name, value] of draft.values) {
      for (const box of form.querySelectorAll(`[name="${name}"]`)) {
        if (box.type === "radio" || (box.type === "checkbox" && (name === "most_active" || name === "sells"))) box.checked = box.checked || box.value === value;
        else if (box.type === "checkbox") box.checked = value !== null;
        else box.value = value;
      }
    }
  }
  for (const way of form.querySelectorAll("[data-way]")) {
    const [box, tick] = way.querySelectorAll("input");
    use(way.dataset.way, Boolean(box.value || tick.checked || way.querySelector(".errorlist") || draft?.open.includes(way.dataset.way)));
    box.dispatchEvent(new Event("input"));
  }

  // The server checks each step, with the same rules as when it saves.
  const check = async () => {
    const data = new FormData(form);
    data.delete("logo");
    const answer = await fetch(form.dataset.checkUrl, { method: "POST", body: data, signal: AbortSignal.timeout(12000) });
    if (!answer.ok || answer.redirected) throw new Error("No answer");
    return answer.json();
  };

  const showErrors = (errors) => {
    const stage = stages[step];
    let first;
    for (const old of stage.querySelectorAll(".errorlist")) old.remove();
    for (const box of stage.querySelectorAll("[aria-invalid]")) box.removeAttribute("aria-invalid");
    for (const [name, words] of Object.entries(errors)) {
      const box = stage.querySelector(`[name="${name}"]`);
      if (!box) continue; // It belongs to another step.
      const list = document.createElement("ul");
      list.className = "errorlist";
      list.setAttribute("role", "alert");
      list.append(...words.map((each) => Object.assign(document.createElement("li"), { textContent: each })));
      const place = stage.querySelector(`[data-errors="${name}"]`);
      if (place) place.append(list);
      else {
        box.after(list);
        box.setAttribute("aria-invalid", "true");
      }
      first ??= place ? list : box;
    }
    first?.focus();
    first?.scrollIntoView({ block: "center" });
    return Boolean(first);
  };

  const showAddress = (words) => { if (words) address.textContent = `Your address: ${words}. It stays the same afterwards.`; };

  const goOn = async () => {
    if (busy) return;
    busy = true;
    next.disabled = true;
    try {
      const answer = await check();
      showAddress(answer.address);
      form.dataset.address = answer.address;
      if (showErrors(answer.errors)) return;
    } catch {
      // The connection dropped. The server checks everything again at the end.
      const missing = [...stages[step].querySelectorAll("input, select")].find((box) => !box.checkValidity());
      if (missing) return missing.reportValidity();
    } finally {
      busy = false;
      next.disabled = false;
    }
    go(step + 1);
    history.pushState({ step }, "");
  };
  next.addEventListener("click", goOn);
  back.addEventListener("click", () => {
    // The phone's own Back button does the same.
    if (history.state?.step === step && history.state.step > opened) history.back();
    else { go(step - 1); history.replaceState({ step }, ""); }
  });
  addEventListener("popstate", (event) => { if (event.state && "step" in event.state) go(event.state.step); });

  // Enter moves on, and only sends the form from the last step.
  form.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.target.tagName !== "INPUT" || step === stages.length - 1) return;
    event.preventDefault();
    goOn();
  });

  form.elements.name.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(async () => {
      try { showAddress((await check()).address); } catch { /* The words under the box still make sense. */ }
    }, 500);
  });
  form.addEventListener("input", ({ target }) => {
    // A warning goes as soon as they start to fix it.
    if (target.hasAttribute("aria-invalid")) {
      target.removeAttribute("aria-invalid");
      target.parentElement.querySelector(".errorlist")?.remove();
    }
    remember();
  });

  form.elements.logo.addEventListener("change", ({ target }) => {
    const [file] = target.files;
    if (logo) URL.revokeObjectURL(logo);
    logo = file ? URL.createObjectURL(file) : "";
    document.getElementById("logo-name").textContent = file ? file.name : "JPG or PNG. A wide logo on white works best.";
    if (logo) form.querySelector(".logo-seen").replaceChildren(Object.assign(new Image(), { src: logo, alt: "" }));
  });

  // The last step shows the shop they're about to open.
  const showShop = () => {
    const name = form.elements.name.value.trim();
    const initials = name.split(/\s+/).filter((word) => /^[\p{L}\p{N}]/u.test(word)).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
    document.getElementById("ready-name").textContent = name;
    document.getElementById("ready-address").textContent = form.dataset.address || "";
    form.querySelector(".ready-logo").replaceChildren(logo ? Object.assign(new Image(), { src: logo, alt: "" }) : initials);
    form.querySelector(".ready").hidden = !name;
  };

  form.addEventListener("submit", () => { try { sessionStorage.removeItem(saved); } catch { /* Private browsing. */ } });

  const opened = "returned" in form.dataset ? Number(form.dataset.first) : draft?.step || 0;
  form.classList.add("by-step");
  form.noValidate = true; // A box the browser wants filled may be on a hidden step. The server checks them all.
  history.replaceState({ step: opened }, "");
  go(opened, { focus: false });
}
