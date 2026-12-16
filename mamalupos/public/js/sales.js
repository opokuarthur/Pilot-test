let products = [];
let cart = [];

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
  productPicker.refresh();
}

// ---- Search-as-you-type product picker (shared with Inventory and Fridge) ----

function availableFor(product) {
  return round2(product.quantity - cartQtyFor(product.id));
}

const productPicker = createProductPicker({
  input: productSearch,
  list: productOptions,
  getItems: () => products,
  isDisabled: (p) => availableFor(p) <= 0,
  describe: (p) => {
    const left = availableFor(p);
    const stock = left <= 0 ? 'Out of stock' : `${left} ${escapeHtml(p.unit || 'in stock')}`;
    return `${stock} · ${formatMoney(p.sellingPrice)}`;
  },
  onChoose: (product) => {
    unitPriceInput.value = product.sellingPrice;
    itemError.hidden = true;
    updateStockHint();
    // jump to quantity only when picked from the list (not when the box was left with an exact name)
    if (document.activeElement === productSearch) {
      quantityInput.focus();
      quantityInput.select();
    }
  },
  onClear: () => {
    unitPriceInput.value = '';
    updateStockHint();
  },
});

function clearProductChoice() {
  productPicker.clear();
  unitPriceInput.value = '';
  updateStockHint();
}

function cartQtyFor(productId) {
  return cart.filter((i) => i.productId === productId).reduce((sum, i) => sum + i.quantity, 0);
}

function updateStockHint() {
  const productId = productPicker.value;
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

  const productId = productPicker.value;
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
