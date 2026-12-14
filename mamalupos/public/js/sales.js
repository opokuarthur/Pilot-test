let products = [];
let cart = [];
let selectedProductId = null;

const productSearch = document.getElementById('product-search');
const productOptions = document.getElementById('product-options');
const quantityInput = document.getElementById('item-quantity');
const unitPriceInput = document.getElementById('item-unit-price');
const discountInput = document.getElementById('item-discount');
const itemForm = document.getElementById('add-item-form');
const itemError = document.getElementById('item-error');
const stockHint = document.getElementById('stock-hint');

const cartItemsEl = document.getElementById('cart-items');
const cartEmptyEl = document.getElementById('cart-empty');
const cartTotalsEl = document.getElementById('cart-totals');
const checkoutBtn = document.getElementById('checkout-btn');
const checkoutError = document.getElementById('checkout-error');
const paymentMethodSelect = document.getElementById('payment-method');
const paymentStatusSelect = document.getElementById('payment-status');
const creditFields = document.getElementById('credit-fields');
const amountPaidField = document.getElementById('amount-paid-field');
const customerNameInput = document.getElementById('customer-name');
const amountPaidInput = document.getElementById('amount-paid');

const receiptCard = document.getElementById('receipt-card');
const receiptBody = document.getElementById('receipt-body');

let cartTotal = 0;

/** How much is being paid right now: the whole total, the part-payment, or nothing on credit. */
function amountDueNow() {
  const status = paymentStatusSelect.value;
  if (status === 'paid') return cartTotal;
  if (status === 'partial') return Number(amountPaidInput.value) || 0;
  return 0;
}

const cashGivenField = document.getElementById('cash-given-field');
const cashChange = setupCashChange({
  input: document.getElementById('cash-given'),
  line: document.getElementById('change-line'),
  getDue: amountDueNow,
});
// Typing a new amount clears an old "short" message under the button.
document.getElementById('cash-given').addEventListener('input', () => {
  document.getElementById('checkout-error').hidden = true;
});

function updatePaymentStatusFields() {
  const status = paymentStatusSelect.value;
  creditFields.hidden = status === 'paid';
  amountPaidField.hidden = status !== 'partial';
  // Cash given only makes sense when cash is being handed over now.
  cashGivenField.hidden = paymentMethodSelect.value !== 'cash' || status === 'credit';
  cashChange.refresh();
}

paymentStatusSelect.addEventListener('change', updatePaymentStatusFields);
paymentMethodSelect.addEventListener('change', updatePaymentStatusFields);
amountPaidInput.addEventListener('input', () => cashChange.refresh());
updatePaymentStatusFields();

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

async function loadProducts() {
  products = await api.get('/api/inventory');
  populateProductSelect();
  updateStockHint();
}

async function loadCustomerNames() {
  const names = await api.get('/api/customers/names');
  document.getElementById('known-customers').innerHTML = names.map((n) => `<option value="${escapeHtml(n)}">`).join('');
}

function populateProductSelect() {
  if (selectedProductId && !products.some((p) => p.id === selectedProductId)) {
    clearProductChoice();
  }
  if (!productOptions.hidden) renderProductOptions();
}

// ---- Search-as-you-type product picker --------------------------------

let visibleOptions = [];
let activeIndex = -1;

function highlight(name, query) {
  const i = query ? name.toLowerCase().indexOf(query) : -1;
  if (i < 0) return escapeHtml(name);
  return (
    escapeHtml(name.slice(0, i)) +
    `<mark>${escapeHtml(name.slice(i, i + query.length))}</mark>` +
    escapeHtml(name.slice(i + query.length))
  );
}

function matchingProducts(query) {
  const q = query.trim().toLowerCase();
  if (!q) return products.slice();
  const words = q.split(/\s+/);
  return products
    .filter((p) => {
      const text = `${p.name} ${p.category || ''}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => {
      // names that start with what was typed come first
      const as = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bs = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      return as - bs || a.name.localeCompare(b.name);
    });
}

function availableFor(product) {
  return round2(product.quantity - cartQtyFor(product.id));
}

function renderProductOptions() {
  const query = productSearch.value.trim().toLowerCase();
  visibleOptions = matchingProducts(productSearch.value);
  if (activeIndex >= visibleOptions.length) activeIndex = visibleOptions.length - 1;
  if (activeIndex < 0) activeIndex = visibleOptions.findIndex((p) => availableFor(p) > 0);

  if (!visibleOptions.length) {
    productOptions.innerHTML = `<li class="combo-empty">No products match "${escapeHtml(productSearch.value.trim())}".</li>`;
  } else {
    productOptions.innerHTML = visibleOptions
      .map((p, i) => {
        const left = availableFor(p);
        const out = left <= 0;
        const stock = out ? 'Out of stock' : `${left} ${escapeHtml(p.unit || 'in stock')}`;
        return `
          <li class="combo-option${i === activeIndex ? ' active' : ''}" id="product-option-${p.id}" role="option"
              data-index="${i}" aria-selected="${i === activeIndex}" ${out ? 'aria-disabled="true"' : ''}>
            <span class="co-name">${highlight(p.name, query)}</span>
            <span class="co-meta">${stock} · ${formatMoney(p.sellingPrice)}</span>
          </li>`;
      })
      .join('');
  }
  const active = visibleOptions[activeIndex];
  if (active) {
    productSearch.setAttribute('aria-activedescendant', `product-option-${active.id}`);
    const el = document.getElementById(`product-option-${active.id}`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  } else {
    productSearch.removeAttribute('aria-activedescendant');
  }
}

function openProductOptions() {
  productOptions.hidden = false;
  productSearch.setAttribute('aria-expanded', 'true');
  renderProductOptions();
}

function closeProductOptions() {
  productOptions.hidden = true;
  productSearch.setAttribute('aria-expanded', 'false');
  productSearch.removeAttribute('aria-activedescendant');
  activeIndex = -1;
}

function chooseProduct(product) {
  if (!product || availableFor(product) <= 0) return;
  selectedProductId = product.id;
  productSearch.value = product.name;
  unitPriceInput.value = product.sellingPrice;
  itemError.hidden = true;
  closeProductOptions();
  updateStockHint();
  quantityInput.focus();
  quantityInput.select();
}

function clearProductChoice() {
  selectedProductId = null;
  productSearch.value = '';
  unitPriceInput.value = '';
  updateStockHint();
}

function moveActive(step) {
  if (!visibleOptions.length) return;
  let i = activeIndex;
  for (let tries = 0; tries < visibleOptions.length; tries++) {
    i = (i + step + visibleOptions.length) % visibleOptions.length;
    if (availableFor(visibleOptions[i]) > 0) break;
  }
  activeIndex = i;
  renderProductOptions();
}

productSearch.addEventListener('input', () => {
  // typing again means a new search, so forget the earlier choice
  selectedProductId = null;
  unitPriceInput.value = '';
  updateStockHint();
  activeIndex = -1;
  openProductOptions();
});

productSearch.addEventListener('click', () => {
  if (productOptions.hidden) openProductOptions();
});

productSearch.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (productOptions.hidden) openProductOptions();
    else moveActive(1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (productOptions.hidden) openProductOptions();
    else moveActive(-1);
  } else if (e.key === 'Enter') {
    if (!productOptions.hidden) {
      e.preventDefault();
      chooseProduct(visibleOptions[activeIndex]);
    }
  } else if (e.key === 'Escape') {
    if (!productOptions.hidden) {
      e.preventDefault();
      closeProductOptions();
    }
  }
});

// mousedown (not click) so the choice happens before the box loses focus
productOptions.addEventListener('mousedown', (e) => {
  const li = e.target.closest('.combo-option');
  if (!li) return;
  e.preventDefault();
  chooseProduct(visibleOptions[Number(li.dataset.index)]);
});

productSearch.addEventListener('blur', () => {
  closeProductOptions();
  // left with a half-typed name that matches exactly one product: take it
  if (!selectedProductId && productSearch.value.trim()) {
    const exact = products.find((p) => p.name.toLowerCase() === productSearch.value.trim().toLowerCase());
    if (exact && availableFor(exact) > 0) {
      selectedProductId = exact.id;
      productSearch.value = exact.name;
      unitPriceInput.value = exact.sellingPrice;
      updateStockHint();
    }
  }
});

function cartQtyFor(productId) {
  return cart.filter((i) => i.productId === productId).reduce((sum, i) => sum + i.quantity, 0);
}

function updateStockHint() {
  const productId = selectedProductId;
  const product = products.find((p) => p.id === productId);
  if (!product) {
    stockHint.textContent = '';
    return;
  }
  const inCart = cartQtyFor(productId);
  const remaining = round2(product.quantity - inCart);
  const unitLabel = product.unit || 'unit(s)';
  stockHint.textContent = inCart
    ? `${remaining} ${unitLabel} available (${inCart} already in cart)`
    : `${remaining} ${unitLabel} available`;
}

itemForm.addEventListener('submit', (e) => {
  e.preventDefault();
  itemError.hidden = true;

  const productId = selectedProductId;
  const product = products.find((p) => p.id === productId);
  const quantity = Number(quantityInput.value);
  const unitPrice = Number(unitPriceInput.value);
  const discount = Number(discountInput.value) || 0;

  if (!product) {
    productSearch.focus();
    return showItemError('Search for a product and pick it from the list first.');
  }
  if (!(quantity > 0)) {
    return showItemError('Quantity must be greater than zero.');
  }
  if (unitPriceInput.value.trim() === '' || !(unitPrice >= 0)) {
    return showItemError('Enter a unit price of 0 or more.');
  }
  if (discount < 0) {
    return showItemError('Discount cannot be negative.');
  }
  if (discount > quantity * unitPrice) {
    return showItemError('Discount cannot exceed the line total.');
  }

  const alreadyInCart = cartQtyFor(productId);
  if (alreadyInCart + quantity > product.quantity) {
    return showItemError(
      `Only ${round2(product.quantity - alreadyInCart)} ${product.unit || 'unit(s)'} of "${product.name}" left to sell.`
    );
  }

  cart.push({
    productId,
    productName: product.name,
    unit: product.unit,
    quantity,
    unitPrice,
    discount,
    lineTotal: round2(quantity * unitPrice - discount),
  });

  quantityInput.value = '1';
  discountInput.value = '0';
  clearProductChoice();
  renderCart();
  productSearch.focus(); // ready to search for the next product
});

function showItemError(message) {
  itemError.textContent = message;
  itemError.hidden = false;
}

function renderCart() {
  const hasItems = cart.length > 0;
  cartEmptyEl.hidden = hasItems;
  cartTotalsEl.hidden = !hasItems;
  checkoutBtn.disabled = !hasItems;

  cartItemsEl.innerHTML = cart
    .map((item, idx) => {
      const discountNote = item.discount ? ` less ${formatMoney(item.discount)} discount` : '';
      return `
        <div class="cart-item">
          <div>
            <div class="name">${escapeHtml(item.productName)}</div>
            <div class="meta">${item.quantity} x ${formatMoney(item.unitPrice)}${discountNote}</div>
          </div>
          <div style="text-align:right">
            <div class="line-total">${formatMoney(item.lineTotal)}</div>
            <button type="button" class="cart-remove" data-remove="${idx}">Remove</button>
          </div>
        </div>
      `;
    })
    .join('');

  const subtotal = cart.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const discountTotal = cart.reduce((sum, i) => sum + i.discount, 0);
  const total = subtotal - discountTotal;

  document.getElementById('cart-subtotal').textContent = formatMoney(subtotal);
  document.getElementById('cart-discount').textContent = formatMoney(discountTotal);
  document.getElementById('cart-total').textContent = formatMoney(total);
  cartTotal = total;
  cashChange.refresh();
}

cartItemsEl.addEventListener('click', (e) => {
  const idx = e.target.dataset.remove;
  if (idx === undefined) return;
  cart.splice(Number(idx), 1);
  renderCart();
  updateStockHint();
});

checkoutBtn.addEventListener('click', async () => {
  checkoutError.hidden = true;
  const cashProblem = cashGivenField.hidden ? null : cashChange.problem();
  if (cashProblem) {
    checkoutError.textContent = cashProblem;
    checkoutError.hidden = false;
    return;
  }
  setButtonLoading(checkoutBtn, true);

  const paymentStatus = paymentStatusSelect.value;
  const payload = {
    paymentMethod: paymentMethodSelect.value,
    paymentStatus,
    items: cart.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      discount: i.discount,
    })),
  };
  if (paymentStatus !== 'paid') payload.customerName = customerNameInput.value;
  if (paymentStatus === 'partial') payload.amountPaid = amountPaidInput.value;
  if (!cashGivenField.hidden && cashChange.amount() !== null) payload.cashGiven = cashChange.amount();

  try {
    const sale = await api.post('/api/sales', payload);

    renderReceipt(sale);
    cart = [];
    renderCart();
    paymentStatusSelect.value = 'paid';
    customerNameInput.value = '';
    amountPaidInput.value = '';
    cashChange.clear();
    updatePaymentStatusFields();
    await loadProducts();
    showToast('Sale recorded.');
  } catch (err) {
    checkoutError.textContent = err.message;
    checkoutError.hidden = false;
  } finally {
    setButtonLoading(checkoutBtn, false);
    checkoutBtn.disabled = cart.length === 0;
  }
});

function renderReceipt(sale) {
  const lines = sale.items
    .map(
      (i) => `<div class="receipt-line"><span>${escapeHtml(i.productName)} x${i.quantity}</span><span>${formatMoney(i.lineTotal)}</span></div>`
    )
    .join('');

  const statusNote = sale.paymentStatus !== 'paid'
    ? ` &middot; ${sale.paymentStatus} (${escapeHtml(sale.customerName || '')}, ${formatMoney(sale.outstanding)} outstanding)`
    : '';

  receiptBody.innerHTML = `
    <p class="helper-text">Sale #${sale.id} &middot; ${new Date(sale.createdAt.replace(' ', 'T') + 'Z').toLocaleString()} &middot; ${escapeHtml(sale.paymentMethod)}${statusNote}</p>
    ${lines}
    <div class="cart-totals">
      <div class="row"><span>Subtotal</span><span>${formatMoney(sale.subtotal)}</span></div>
      <div class="row"><span>Discount</span><span>${formatMoney(sale.discountTotal)}</span></div>
      <div class="row grand"><span>Total</span><span>${formatMoney(sale.total)}</span></div>
      ${sale.cashGiven != null ? `
      <div class="row"><span>Cash given</span><span>${formatMoney(sale.cashGiven)}</span></div>
      <div class="row change-row"><span>Change</span><span>${formatMoney(sale.change)}</span></div>` : ''}
    </div>
    <a class="btn btn-secondary receipt-print-btn" href="/receipt-print.html?saleId=${sale.id}&from=sales&print=1" target="_blank" rel="noopener">Print Receipt</a>
  `;
  receiptCard.hidden = false;
}

(async function init() {
  try {
    await loadProducts();
    await loadCustomerNames();
  } catch (err) {
    showToast(err.message, true);
  }
})();
