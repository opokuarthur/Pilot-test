let items = [];
let cart = []; // { id, name, price, quantity }
let paymentMethod = 'cash';

const tilesEl = document.getElementById('tiles');
const tilesEmpty = document.getElementById('tiles-empty');
const searchInput = document.getElementById('search');
const cartItemsEl = document.getElementById('cart-items');
const cartEmptyEl = document.getElementById('cart-empty');
const cartTotalsEl = document.getElementById('cart-totals');
const checkoutBtn = document.getElementById('checkout-btn');

let cartTotal = 0;
const cashGivenField = document.getElementById('cash-given-field');
const cashChange = setupCashChange({
  input: document.getElementById('cash-given'),
  line: document.getElementById('change-line'),
  getDue: () => cartTotal,
});
// Typing a new amount clears an old "short" message under the button.
document.getElementById('cash-given').addEventListener('input', () => {
  document.getElementById('checkout-error').hidden = true;
});
const checkoutError = document.getElementById('checkout-error');

function inCart(id) {
  const line = cart.find((c) => c.id === id);
  return line ? line.quantity : 0;
}

function tileHtml(item) {
  const qty = inCart(item.id);
  const left = round2(item.quantity - qty);
  const out = item.quantity <= 0;
  const low = !out && item.quantity <= 5;
  const leftText = out ? 'Out of stock' : `${formatQty(left)} left in fridge${low ? ' · low' : ''}`;
  return `
    <button type="button" class="tile${qty ? ' selected' : ''}" data-add="${item.id}" ${out || left <= 0 ? 'disabled' : ''}>
      ${qty ? `<span class="t-qty">${formatQty(qty)} in cart</span>` : ''}
      <span class="t-name">${escapeHtml(item.name)}</span>
      <span class="t-price">${formatMoney(item.sellingPrice)}</span>
      <span class="t-left${low ? ' low' : ''}">${leftText}</span>
    </button>`;
}

function renderTiles() {
  const q = searchInput.value.trim().toLowerCase();
  const visible = items.filter((i) => !q || i.name.toLowerCase().includes(q));

  tilesEmpty.hidden = visible.length > 0;
  if (!visible.length) {
    tilesEmpty.innerHTML = items.length
      ? renderEmptyState({ title: 'No fridge items match', message: 'Try a different search.' })
      : renderEmptyState({
          title: 'Nothing in the fridge list yet',
          message: 'Add fridge items on the <a href="/fridge-stock.html">Fridge Stock</a> tab first.',
          icon: FRIDGE_ICON,
        });
  }

  const drinks = visible.filter((i) => i.sourceProductId);
  const others = visible.filter((i) => !i.sourceProductId);
  const group = (label, list) =>
    list.length ? `<div class="group-label">${label}</div><div class="tile-grid">${list.map(tileHtml).join('')}</div>` : '';
  tilesEl.innerHTML = group('Drinks', drinks) + group('Snacks &amp; others', others);
}

function renderCart() {
  const hasItems = cart.length > 0;
  cartEmptyEl.hidden = hasItems;
  cartTotalsEl.hidden = !hasItems;
  checkoutBtn.disabled = !hasItems;

  cartItemsEl.innerHTML = cart
    .map(
      (line) => `
        <div class="cart-item">
          <div>
            <div class="name">${escapeHtml(line.name)}</div>
            <div class="meta">
              <span class="qty-stepper">
                <button type="button" data-dec="${line.id}" aria-label="One less ${escapeHtml(line.name)}">−</button>
                ${formatQty(line.quantity)}
                <button type="button" data-inc="${line.id}" aria-label="One more ${escapeHtml(line.name)}">+</button>
              </span>
              × ${formatMoney(line.price)}
            </div>
          </div>
          <div style="text-align:right">
            <div class="line-total">${formatMoney(line.price * line.quantity)}</div>
            <button type="button" class="cart-remove" data-remove="${line.id}">Remove</button>
          </div>
        </div>`
    )
    .join('');

  const total = cart.reduce((sum, l) => sum + l.price * l.quantity, 0);
  document.getElementById('cart-total').textContent = formatMoney(total);
  cartTotal = total;
  cashGivenField.hidden = paymentMethod !== 'cash' || !hasItems;
  cashChange.refresh();
  checkoutBtn.textContent = hasItems ? `Complete Fridge Sale · ${formatMoney(total)}` : 'Complete Fridge Sale';
}

function addOne(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  if (inCart(id) + 1 > item.quantity) {
    showToast(`Only ${formatQty(item.quantity)} "${item.name}" in the fridge.`, true);
    return;
  }
  const line = cart.find((c) => c.id === id);
  if (line) line.quantity += 1;
  else cart.push({ id, name: item.name, price: item.sellingPrice, quantity: 1 });
  renderAll();
}

function removeOne(id) {
  const line = cart.find((c) => c.id === id);
  if (!line) return;
  line.quantity -= 1;
  if (line.quantity <= 0) cart = cart.filter((c) => c.id !== id);
  renderAll();
}

function renderAll() {
  renderTiles();
  renderCart();
}

tilesEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-add]');
  if (btn) addOne(Number(btn.dataset.add));
});

cartItemsEl.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.inc) addOne(Number(t.dataset.inc));
  if (t.dataset.dec) removeOne(Number(t.dataset.dec));
  if (t.dataset.remove) {
    cart = cart.filter((c) => c.id !== Number(t.dataset.remove));
    renderAll();
  }
});

document.getElementById('payment-choices').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-method]');
  if (!btn) return;
  paymentMethod = btn.dataset.method;
  document.querySelectorAll('#payment-choices .choice').forEach((b) => {
    const on = b === btn;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
  renderCart();
});

searchInput.addEventListener('input', renderTiles);

checkoutBtn.addEventListener('click', async () => {
  checkoutError.hidden = true;
  const cashProblem = cashGivenField.hidden ? null : cashChange.problem();
  if (cashProblem) {
    checkoutError.textContent = cashProblem;
    checkoutError.hidden = false;
    return;
  }
  setButtonLoading(checkoutBtn, true);
  try {
    const sale = await api.post('/api/sales', {
      channel: 'fridge',
      paymentMethod,
      paymentStatus: 'paid',
      cashGiven: !cashGivenField.hidden ? cashChange.amount() : null,
      items: cart.map((l) => ({ productId: l.id, quantity: l.quantity, unitPrice: l.price, discount: 0 })),
    });
    renderReceipt(sale);
    cart = [];
    cashChange.clear();
    await Promise.all([loadItems(), loadSummary()]);
    showToast('Fridge sale recorded.');
  } catch (err) {
    checkoutError.textContent = err.message;
    checkoutError.hidden = false;
  } finally {
    setButtonLoading(checkoutBtn, false);
    renderCart();
  }
});

function renderReceipt(sale) {
  const lines = sale.items
    .map((i) => `<div class="receipt-line"><span>${escapeHtml(i.productName)} x${formatQty(i.quantity)}</span><span>${formatMoney(i.lineTotal)}</span></div>`)
    .join('');
  document.getElementById('receipt-body').innerHTML = `
    <p class="helper-text">Sale #${sale.id} &middot; ${formatWhen(sale.createdAt)} &middot; ${escapeHtml(sale.paymentMethod)}</p>
    ${lines}
    <div class="cart-totals"><div class="row grand"><span>Total</span><span>${formatMoney(sale.total)}</span></div>${sale.cashGiven != null ? `
      <div class="row"><span>Cash given</span><span>${formatMoney(sale.cashGiven)}</span></div>
      <div class="row change-row"><span>Change</span><span>${formatMoney(sale.change)}</span></div>` : ''}</div>
    <a class="btn btn-secondary receipt-print-btn" href="/receipt-print.html?saleId=${sale.id}&from=fridge&print=1" target="_blank" rel="noopener">Print Receipt</a>`;
  document.getElementById('receipt-card').hidden = false;
}

async function loadItems() {
  items = await api.get('/api/fridge/items');
  renderAll();
}

async function loadSummary() {
  const s = await api.get('/api/fridge/summary');
  document.getElementById('stat-sales-today').textContent = formatMoney(s.salesToday);
  document.getElementById('stat-sales-count').textContent = `${s.salesCountToday} sale${s.salesCountToday === 1 ? '' : 's'}`;
  document.getElementById('stat-items-today').textContent = formatQty(s.itemsSoldToday);
}

(async function init() {
  try {
    await Promise.all([loadItems(), loadSummary()]);
  } catch (err) {
    showToast(err.message, true);
  }
})();
