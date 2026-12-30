// Lets a vendor open the link they've just pasted, before they save it.
for (const link of document.querySelectorAll("[data-check]")) {
  const box = document.getElementById(link.dataset.check);
  const show = () => {
    const words = box.value.trim();
    const pasted = words.match(/https?:\/\/\S+/);
    const url = pasted ? pasted[0] : words.includes("/") && !/\s|:/.test(words) ? `https://${words}` : "";
    link.hidden = !url;
    if (url) link.href = url;
  };
  box.addEventListener("input", show);
  show();
}
