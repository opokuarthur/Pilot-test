// Choosing a size, price or order shows the items straight away. Without this script, the button does it.
for (const form of document.querySelectorAll("[data-sorts]")) {
  form.classList.add("instant");
  form.addEventListener("change", (event) => {
    if (event.target.tagName === "SELECT") form.requestSubmit();
  });
  // Empty boxes would only make the address longer.
  form.addEventListener("submit", () => {
    for (const box of form.elements) if (box.name && (!box.value || (box.name === "sort" && box.value === "new"))) box.disabled = true;
  });
}
// Coming back with the back button: the boxes must work again.
addEventListener("pageshow", () => {
  for (const box of document.querySelectorAll("[data-sorts] [disabled]")) box.disabled = false;
});
