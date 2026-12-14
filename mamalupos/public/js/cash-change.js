// "Cash given" box on the sale screens: shows the change to give back as the cashier types.
//   setupCashChange({ input, line, getDue }) -> { refresh, amount, problem, clear }
//   getDue(): how much is being paid now (the total, or the part-payment).
function setupCashChange({ input, line, getDue }) {
  const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  function amount() {
    const raw = input.value.trim();
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? round(n) : NaN;
  }

  function problem() {
    const given = amount();
    if (given === null) return null;
    if (Number.isNaN(given) || given < 0) return 'Cash given must be a number.';
    const due = round(getDue() || 0);
    if (given < due) return `Cash given is ${formatMoney(due - given)} short of the ${formatMoney(due)} being paid.`;
    return null;
  }

  function refresh() {
    const given = amount();
    const due = round(getDue() || 0);
    if (given === null || Number.isNaN(given) || due <= 0) {
      line.hidden = true;
      input.classList.remove('invalid');
      return;
    }
    line.hidden = false;
    const short = given < due;
    line.classList.toggle('short', short);
    input.classList.toggle('invalid', short);
    line.innerHTML = short
      ? `<span>Short by</span><b>${formatMoney(due - given)}</b>`
      : `<span>Change to give</span><b>${formatMoney(given - due)}</b>`;
  }

  function clear() {
    input.value = '';
    refresh();
  }

  input.addEventListener('input', refresh);
  return { refresh, amount, problem, clear };
}
