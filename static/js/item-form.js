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

// Sizes: each one is a row with its own stock.
const stocks = document.querySelector("#stocks");
const chips = document.querySelector("#chips");
const ONE_SIZE = "One size";
const rows = () => [...stocks.querySelectorAll(".stock")];
const sizeOf = (row) => row.querySelector("[name=size]").value;
const findRow = (size) => rows().find((row) => sizeOf(row).toLowerCase() === size.toLowerCase());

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
function showSizes() {
  // Any size the vendor typed gets its own button, so it can be removed too.
  for (const size of rows().map(sizeOf)) {
    if (size !== ONE_SIZE && ![...chips.children].some((c) => c.dataset.size?.toLowerCase() === size.toLowerCase())) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.dataset.size = chip.textContent = size;
      chips.insertBefore(chip, document.querySelector("#other-size"));
    }
  }
  for (const chip of chips.querySelectorAll("[data-size]")) chip.setAttribute("aria-pressed", Boolean(findRow(chip.dataset.size)));
  // Keep the boxes in the same order as the buttons.
  for (const chip of chips.querySelectorAll("[data-size]")) {
    const row = findRow(chip.dataset.size);
    if (row) stocks.append(row);
  }
}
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
}
document.querySelector("#other-add").addEventListener("click", addOther);
document.querySelector("#other-name").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addOther();
  }
});
showSizes();

// Stop a double tap from posting the same item twice.
form.addEventListener("submit", () => {
  form.querySelector(".btn.dark").disabled = true;
});
addEventListener("pageshow", () => {
  form.querySelector(".btn.dark").disabled = false;
});
