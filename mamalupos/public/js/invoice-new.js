let items = [];

const itemForm = document.getElementById('add-item-form');
const itemError = document.getElementById('item-error');
const descriptionInput = document.getElementById('item-description');
const quantityInput = document.getElementById('item-quantity');
const unitPriceInput = document.getElementById('item-unit-price');
const discountInput = document.getElementById('item-discount');

const cartItemsEl = document.getElementById('cart-items');
const cartEmptyEl = document.getElementById('cart-empty');
const cartTotalsEl = document.getElementById('cart-totals');
const createBtn = document.getElementById('create-btn');
const createError = document.getElementById('create-error');

const customerNameInput = document.getElementById('customer-name');
const customerContactInput = document.getElementById('customer-contact');
const issueDateInput = document.getElementById('issue-date');
const dueDateInput = document.getElementById('due-date');
const notesInput = document.getElementById('notes');

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

itemForm.addEventListener('submit', (e) => {
  e.preventDefault();
  itemError.hidden = true;

  const description = descriptionInput.value.trim();
  const quantity = Number(quantityInput.value);
  const unitPrice = Number(unitPriceInput.value);
  const discount = Number(discountInput.value) || 0;

  if (!description) return showItemError('Description is required.');
  if (!(quantity > 0)) return showItemError('Quantity must be greater than zero.');
  if (!(unitPrice >= 0)) return showItemError('Unit price cannot be negative.');
  if (discount < 0) return showItemError('Discount cannot be negative.');
  if (discount > quantity * unitPrice) return showItemError('Discount cannot exceed the line total.');

  items.push({
    description,
    quantity,
    unitPrice,
    discount,
    lineTotal: round2(quantity * unitPrice - discount),
  });

  descriptionInput.value = '';
  quantityInput.value = '1';
  discountInput.value = '0';
  descriptionInput.focus();
  renderItems();
});

function showItemError(message) {
  itemError.textContent = message;
  itemError.hidden = false;
}

function renderItems() {
  const hasItems = items.length > 0;
  cartEmptyEl.hidden = hasItems;
  cartTotalsEl.hidden = !hasItems;
  createBtn.disabled = !hasItems;

  cartItemsEl.innerHTML = items
    .map((item, idx) => {
      const discountNote = item.discount ? ` less ${formatMoney(item.discount)} discount` : '';
      return `
        <div class="cart-item">
          <div>
            <div class="name">${escapeHtml(item.description)}</div>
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

  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const discountTotal = items.reduce((sum, i) => sum + i.discount, 0);
  const total = subtotal - discountTotal;

  document.getElementById('cart-subtotal').textContent = formatMoney(subtotal);
  document.getElementById('cart-discount').textContent = formatMoney(discountTotal);
  document.getElementById('cart-total').textContent = formatMoney(total);
}

cartItemsEl.addEventListener('click', (e) => {
  const idx = e.target.dataset.remove;
  if (idx === undefined) return;
  items.splice(Number(idx), 1);
  renderItems();
});

createBtn.addEventListener('click', async () => {
  createError.hidden = true;

  if (!customerNameInput.value.trim()) {
    createError.textContent = 'Customer name is required.';
    createError.hidden = false;
    return;
  }

  setButtonLoading(createBtn, true);
  try {
    const invoice = await api.post('/api/invoices', {
      customerName: customerNameInput.value,
      customerContact: customerContactInput.value || null,
      issueDate: issueDateInput.value,
      dueDate: dueDateInput.value || null,
      notes: notesInput.value || null,
      items,
    });
    window.location.href = `/invoice-print.html?invoiceId=${invoice.id}`;
  } catch (err) {
    createError.textContent = err.message;
    createError.hidden = false;
    setButtonLoading(createBtn, false);
  }
});

issueDateInput.value = todayIso();

(async function loadCustomerNames() {
  try {
    const names = await api.get('/api/customers/names');
    document.getElementById('known-customers').innerHTML = names.map((n) => `<option value="${escapeHtml(n)}">`).join('');
  } catch (err) {
    // Autocomplete is a convenience; ignore failures silently.
  }
})();
