// Shows the total as the customer chooses. The server works it out again.
const form = document.querySelector("#checkout");
const fees = JSON.parse(document.querySelector("#fees").textContent);

function showTotal() {
  const fee = form.zone ? fees[form.zone.value] : undefined;
  const total = Number(form.dataset.price) * Number(form.quantity?.value || 1) + Number(fee || 0);
  const text = total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.querySelector("#total").textContent = "GH₵" + text.replace(".00", "");
  if (form.zone) document.querySelector("#total-note").textContent = fee === undefined ? "plus delivery" : "with delivery";
}
form.addEventListener("input", showTotal);
showTotal();

form.addEventListener("submit", () => (form.querySelector(".btn").disabled = true));
addEventListener("pageshow", () => (form.querySelector(".btn").disabled = false));
