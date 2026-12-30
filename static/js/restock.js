// Shows the new total next to each size, and stops a double tap. The server checks both again.
{
  const form = document.getElementById("restock");
  const button = form.querySelector(".btn.wide");
  const total = (box) => {
    const added = Number(box.value);
    box.parentElement.querySelector("output").textContent = added > 0 ? `= ${Number(box.dataset.left) + added}` : "";
  };
  for (const box of form.querySelectorAll("[data-left]")) {
    box.addEventListener("input", () => total(box));
    total(box);
  }
  form.addEventListener("submit", () => { button.disabled = true; });
  addEventListener("pageshow", () => { button.disabled = false; });
}
