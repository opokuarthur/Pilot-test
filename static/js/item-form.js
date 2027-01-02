// Makes posting an item easier. The server checks everything again.
const form = document.querySelector("#item-form");

// Shrink the photo before sending it, to save the vendor's data and time.
form.photo.addEventListener("change", async () => {
  const file = form.photo.files[0];
  if (!file) return;
  let photo = file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#fff";
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    // Skip this if the vendor has already picked a different photo.
    if (form.photo.files[0] !== file) return;
    const files = new DataTransfer();
    files.items.add(new File([blob], "photo.jpg", { type: "image/jpeg" }));
    form.photo.files = files.files;
    photo = blob;
  } catch {
    // This browser can't shrink it, so the original is sent and the server does it.
  }
  const preview = document.querySelector("#preview");
  preview.src = URL.createObjectURL(photo);
  preview.hidden = false;
  document.querySelector(".drop span").hidden = true;
});

// Show the profit while the vendor types.
function showGain() {
  const price = Number(form.price.value), cost = Number(form.cost.value);
  const gain = document.querySelector("#gain");
  const money = (n) => "GH₵" + n.toFixed(2).replace(".00", "");
  if (!price || form.cost.value === "") gain.textContent = "";
  else if (price >= cost) gain.textContent = `You make ${money(price - cost)} on each one`;
  else gain.textContent = `You lose ${money(cost - price)} on each one`;
  gain.classList.toggle("loss", price < cost);
}
form.price.addEventListener("input", showGain);
form.cost.addEventListener("input", showGain);
showGain();

// Sizes: each one is a row with its own stock. Which ones we offer depends on what the item is (catalog/kinds.py).
const KINDS = JSON.parse(document.querySelector("#kinds").textContent);
const stocks = document.querySelector("#stocks");
const chips = document.querySelector("#chips");
const sizeKinds = document.querySelector("#size-kinds");
const category = form.elements.category;
const ONE_SIZE = "One size";
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const rows = () => [...stocks.querySelectorAll(".stock")];
const sizeOf = (row) => row.querySelector("[name=size]").value;
const findRow = (size) => rows().find((row) => same(sizeOf(row), size));
const buttons = () => [...chips.querySelectorAll("[data-size]")];
let kind, group = 0;

function addRow(size) {
  const row = document.querySelector("#stock-row").content.firstElementChild.cloneNode(true);
  row.querySelector("span").textContent = size;
  row.querySelector("[name=size]").value = size;
  stocks.append(row);
}
function toggle(size) {
  const row = findRow(size);
  if (row) row.remove();
  else {
    findRow(ONE_SIZE)?.remove();
    addRow(size);
  }
  if (!rows().length) addRow(ONE_SIZE);
  showSizes();
}
function addButton(size, its) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.size = button.textContent = size;
  if (its !== undefined) button.dataset.group = its;
  chips.insertBefore(button, document.querySelector("#other-size"));
}
function showSizes() {
  // Any size the vendor typed gets its own button, so it can be removed too.
  for (const size of rows().map(sizeOf)) {
    if (size !== ONE_SIZE && !buttons().some((button) => same(button.dataset.size, size))) addButton(size);
  }
  for (const button of buttons()) {
    const row = findRow(button.dataset.size);
    button.setAttribute("aria-pressed", Boolean(row));
    // One group shows at a time, and whatever they've already picked.
    button.hidden = !row && "group" in button.dataset && Number(button.dataset.group) !== group;
    if (row) stocks.append(row); // Keeps the boxes in the same order as the buttons.
  }
  for (const button of sizeKinds.children) button.setAttribute("aria-pressed", Number(button.dataset.group) === group);
  const plain = findRow(ONE_SIZE);
  if (plain) plain.querySelector("span").textContent = kind?.one || "How many";
  document.querySelector("#one-price").hidden = !(kind?.split && rows().length > 1);
}
function setKind() {
  const old = kind;
  kind = KINDS[category.value];
  const offered = (each) => each ? each.sizes.flatMap(([, sizes]) => sizes) : [];
  // They changed their mind, so a perfume doesn't keep the M and L of a dress. What's saved already stays.
  if (old && !("saved" in form.dataset)) {
    for (const row of rows()) {
      const size = sizeOf(row);
      if (offered(old).includes(size) && !offered(kind).includes(size)) row.remove();
    }
    if (!rows().length) addRow(ONE_SIZE);
  }
  for (const button of buttons()) button.remove();
  sizeKinds.replaceChildren();
  kind?.sizes.forEach(([name, sizes], number) => {
    for (const size of sizes) addButton(size, number);
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: name });
    button.dataset.group = number;
    sizeKinds.append(button);
  });
  const picked = rows().map(sizeOf);
  group = Math.max(0, kind ? kind.sizes.findIndex(([, sizes]) => sizes.some((size) => picked.includes(size))) : 0);
  chips.hidden = !kind;
  sizeKinds.hidden = !kind || kind.sizes.length < 2;
  document.querySelector("#other").hidden = true;
  document.querySelector("#size-hint").textContent = kind ? kind.hint : "First choose what kind of item it is, and we'll show its sizes.";
  form.elements.name.placeholder = kind?.example || "Black shirt";
  form.elements.description.placeholder = kind?.about || "";
  showSizes();
}
category.addEventListener("change", setKind);
sizeKinds.addEventListener("click", ({ target }) => {
  if (!target.dataset.group) return;
  group = Number(target.dataset.group);
  showSizes();
});
chips.addEventListener("click", (event) => {
  if (event.target.dataset.size) toggle(event.target.dataset.size);
  if (event.target.id === "other-size") {
    document.querySelector("#other").hidden = false;
    document.querySelector("#other-name").focus();
  }
});
function addOther() {
  const input = document.querySelector("#other-name");
  const size = input.value.trim();
  if (size && !findRow(size)) toggle(size);
  input.value = "";
  input.focus();
}
document.querySelector("#other-add").addEventListener("click", addOther);
document.querySelector("#other-name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addOther();
  }
});
setKind();

// Stop a double tap from posting the same item twice.
form.addEventListener("submit", () => {
  form.querySelector(".btn.wide").disabled = true;
});
addEventListener("pageshow", () => {
  form.querySelector(".btn.wide").disabled = false;
});
