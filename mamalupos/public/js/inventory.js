let allProducts = []; // every shop product (for Add Stock)
let products = []; // the ones the stock table shows, after the search
let editingId = null;
let historyId = null;
let isOwner = false;
const LOW_STOCK_THRESHOLD = 5;

const form = document.getElementById('product-form');
const formError = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-btn');
const cancelBtn = document.getElementById('cancel-edit');
const formTitle = document.getElementById('form-title');
const quantityLabel = document.getElementById('quantity-label');
const rowsEl = document.getElementById('product-rows');
const emptyState = document.getElementById('empty-state');
const searchInput = document.getElementById('search');
const knownProductsList = document.getElementById('known-products');
const knownCategoriesList = document.getElementById('known-categories');

// Every word typed must appear in the name or category, so "bel 1.5" finds "Bel Cola 1.5L".
function filterProducts(query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return allProducts;
  return allProducts.filter((p) => {
    const hay = `${p.name} ${p.category || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

async function loadProducts() {
  allProducts = await api.get('/api/inventory');
  products = filterProducts(searchInput.value);
  renderRows();
  restockPicker.refresh();
  if (historyId !== null) {
    if (allProducts.some((p) => p.id === historyId)) loadHistory();
    else closeHistory();
  }
}

async function loadDatalists() {
  const categories = await api.get('/api/inventory/categories');
  knownCategoriesList.innerHTML = categories.map((c) => `<option value="${escapeHtml(c)}">`).join('');

  const names = [...new Set(allProducts.map((p) => p.name))];
  knownProductsList.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}">`).join('');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function quantityCell(p) {
  if (p.quantity === 0) {
    return `<span class="tag tag-danger">Out of stock</span>`;
  }
  if (p.quantity <= LOW_STOCK_THRESHOLD) {
    return `<span class="tag tag-warning">${escapeHtml(String(p.quantity))} &middot; Low stock</span>`;
  }
  return `<span class="tag tag-success">${escapeHtml(String(p.quantity))} in stock</span>`;
}

function renderRows() {
  emptyState.hidden = products.length > 0;
  if (products.length === 0) {
    emptyState.innerHTML = searchInput.value.trim()
      ? renderEmptyState({ title: 'No products match', message: 'Try a different search term.' })
      : renderEmptyState({ title: 'No products yet', message: 'Add your first product using the form above.' });
  }

  rowsEl.innerHTML = products
    .map((p) => {
      const qtyTag = quantityCell(p);
      const costCell = `<td>${formatMoney(p.costPrice)}</td>`;
      const actionsCell = `<td style="white-space:nowrap">
            <button class="btn btn-secondary btn-small" data-history="${p.id}">History</button>
            <button class="btn btn-secondary btn-small" data-edit="${p.id}">Edit</button>
            ${isOwner ? `<button class="btn btn-danger btn-small" data-delete="${p.id}">Delete</button>` : ''}
          </td>`;
      return `
        <tr${p.id === historyId ? ' class="row-selected"' : ''}>
          <td><button type="button" class="product-link" data-history="${p.id}" title="See sales history">${escapeHtml(p.name)}</button></td>
          <td>${p.category ? `<span class="tag">${escapeHtml(p.category)}</span>` : '–'}</td>
          <td>${p.unit ? escapeHtml(p.unit) : '–'}</td>
          ${costCell}
          <td>${formatMoney(p.sellingPrice)}</td>
          <td>${qtyTag}</td>
          ${actionsCell}
        </tr>
      `;
    })
    .join('');
}

const restockError = document.getElementById('restock-error');
const restockPicker = createProductPicker({
  input: document.getElementById('restock-search'),
  list: document.getElementById('restock-options'),
  getItems: () => allProducts,
  describe: (p) => `${escapeHtml(String(p.quantity))}${p.unit ? ' ' + escapeHtml(p.unit) : ''} in stock`,
  onChoose: () => {
    restockError.hidden = true;
    document.getElementById('restock-quantity').focus();
  },
});

function startEdit(id) {
  const product = products.find((p) => p.id === id);
  if (!product) return;

  editingId = id;
  form.elements.name.value = product.name;
  form.elements.unit.value = product.unit || '';
  form.elements.category.value = product.category || '';
  form.elements.costPrice.value = product.costPrice;
  form.elements.sellingPrice.value = product.sellingPrice;
  form.elements.quantity.value = product.quantity;

  formTitle.textContent = `Edit ${product.name}`;
  quantityLabel.textContent = 'Quantity in Stock';
  submitBtn.textContent = 'Save Changes';
  cancelBtn.hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetForm() {
  editingId = null;
  form.reset();
  formTitle.textContent = 'Add New Product';
  quantityLabel.textContent = 'Initial Quantity';
  submitBtn.textContent = 'Add Product';
  cancelBtn.hidden = true;
  formError.hidden = true;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.hidden = true;

  const payload = {
    name: form.elements.name.value,
    unit: form.elements.unit.value || null,
    category: form.elements.category.value || null,
    costPrice: form.elements.costPrice.value,
    sellingPrice: form.elements.sellingPrice.value,
    quantity: form.elements.quantity.value,
  };

  setButtonLoading(submitBtn, true);
  try {
    if (editingId) {
      await api.put(`/api/inventory/${editingId}`, payload);
      showToast('Product updated.');
    } else {
      await api.post('/api/inventory', payload);
      showToast('Product added.');
    }
    resetForm();
    await loadProducts();
    await loadDatalists();
  } catch (err) {
    formError.textContent = err.message;
    formError.hidden = false;
  } finally {
    setButtonLoading(submitBtn, false);
  }
});

cancelBtn.addEventListener('click', resetForm);

rowsEl.addEventListener('click', async (e) => {
  const editId = e.target.dataset.edit;
  const deleteId = e.target.dataset.delete;
  const historyBtn = e.target.closest('[data-history]');

  if (historyBtn) {
    openHistory(Number(historyBtn.dataset.history));
    return;
  }

  if (editId) {
    startEdit(Number(editId));
  }

  if (deleteId) {
    const product = products.find((p) => p.id === Number(deleteId));
    if (!product) return;
    const ok = await confirmDialog({
      title: 'Delete product',
      message: `Delete "${product.name}" from inventory? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;

    try {
      await api.delete(`/api/inventory/${deleteId}`);
      showToast('Product deleted.');
      if (editingId === Number(deleteId)) resetForm();
      await loadProducts();
      await loadDatalists();
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

let searchTimeout;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    products = filterProducts(searchInput.value);
    renderRows();
  }, 120);
});

// Enter in the stock search with exactly one match opens that product's history.
searchInput.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const matches = filterProducts(searchInput.value);
  if (matches.length === 1) openHistory(matches[0].id);
});

document.getElementById('restock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  restockError.hidden = true;

  const productId = restockPicker.value;
  const quantity = document.getElementById('restock-quantity').value;

  if (!productId) {
    restockError.textContent = document.getElementById('restock-search').value.trim()
      ? 'Pick the product from the list that appears as you type.'
      : 'Choose a product first.';
    restockError.hidden = false;
    return;
  }

  const restockSubmitBtn = e.target.querySelector('button[type="submit"]');
  setButtonLoading(restockSubmitBtn, true);
  try {
    await api.post(`/api/inventory/${productId}/restock`, { quantity });
    showToast('Stock added.');
    document.getElementById('restock-quantity').value = '';
    restockPicker.clear();
    await loadProducts();
  } catch (err) {
    restockError.textContent = err.message;
    restockError.hidden = false;
  } finally {
    setButtonLoading(restockSubmitBtn, false);
  }
});

// ---- One product's sales history ------------------------------------------

const historyCard = document.getElementById('history-card');
const historyPeriod = document.getElementById('history-period');

function formatWhen(value) {
  if (!value) return '–';
  const d = new Date(String(value).replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return escapeHtml(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function daysAgo(value) {
  const d = new Date(String(value).replace(' ', 'T') + 'Z');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const that = new Date(d);
  that.setHours(0, 0, 0, 0);
  const n = Math.round((today - that) / 86400000);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  return `${n} days ago`;
}

function qty(n) {
  return escapeHtml(String(Math.round(Number(n) * 100) / 100));
}

function signed(n) {
  const v = Math.round(Number(n) * 100) / 100;
  if (!v) return '0';
  return v > 0 ? `<span class="change-up">+${qty(v)}</span>` : `<span class="change-down">−${qty(-v)}</span>`;
}

function statusTag(status) {
  if (status === 'paid') return '<span class="tag tag-success">paid</span>';
  return `<span class="tag tag-warning">${escapeHtml(status)}</span>`;
}

function stockWhat(row) {
  if (row.kind === 'received') return 'Stock received';
  if (row.kind === 'created') return 'Added to inventory';
  if (row.kind === 'fridge') return `Moved to fridge${row.fridgeItem ? ` (${escapeHtml(row.fridgeItem)})` : ''}`;
  return `Quantity edited: ${qty(row.from)} → ${qty(row.to)}`;
}

function openHistory(id) {
  historyId = id;
  renderRows();
  historyCard.hidden = false;
  loadHistory().then(() => historyCard.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

function closeHistory() {
  historyId = null;
  historyCard.hidden = true;
  renderRows();
}

async function loadHistory() {
  const id = historyId;
  const salesBody = document.getElementById('history-sales');
  const stockBody = document.getElementById('history-stock');
  salesBody.innerHTML = skeletonRows(9, 3);
  stockBody.innerHTML = '';
  const params = historyPeriod.value ? `?days=${historyPeriod.value}` : '';
  let data;
  try {
    data = await api.get(`/api/inventory/${id}/history${params}`);
  } catch (err) {
    showToast(err.message, true);
    return;
  }
  if (id !== historyId) return; // another product was opened meanwhile

  const { product, summary, sales, stock } = data;
  const unit = product.unit ? ` ${escapeHtml(product.unit)}` : '';
  const periodLabel = historyPeriod.options[historyPeriod.selectedIndex].text.toLowerCase();
  document.getElementById('history-title').textContent = `Sales History: ${product.name}`;

  document.getElementById('hist-qty').innerHTML = `${qty(summary.quantitySold)}${unit}`;
  document.getElementById('hist-qty-hint').textContent =
    `in ${summary.salesCount} sale${summary.salesCount === 1 ? '' : 's'}, ${periodLabel}`;
  document.getElementById('hist-money').textContent = formatMoney(summary.moneyTaken);
  document.getElementById('hist-money-hint').textContent = summary.onCredit
    ? `${formatMoney(summary.onCredit)} of it on credit`
    : 'all paid';
  document.getElementById('hist-last').textContent = summary.lastSoldAt ? daysAgo(summary.lastSoldAt) : 'Never';
  document.getElementById('hist-last-hint').textContent = summary.lastSoldAt ? formatWhen(summary.lastSoldAt) : periodLabel;
  document.getElementById('hist-stock').innerHTML = `${qty(product.quantity)}${unit}`;
  document.getElementById('hist-stock-hint').textContent = `selling at ${formatMoney(product.sellingPrice)}`;

  const salesEmpty = document.getElementById('history-sales-empty');
  salesEmpty.hidden = sales.length > 0;
  if (!sales.length) {
    salesEmpty.innerHTML = renderEmptyState({
      title: 'No sales yet',
      message: historyPeriod.value ? `Nothing sold ${periodLabel}. Try "All time".` : 'This product has not been sold yet.',
    });
  }
  salesBody.innerHTML = sales
    .map((r) => `
      <tr>
        <td style="white-space:nowrap">${formatWhen(r.createdAt)}</td>
        <td>#${r.saleId}${r.channel === 'fridge' ? ' <span class="tag">fridge</span>' : ''}</td>
        <td>${qty(r.quantity)}</td>
        <td>${formatMoney(r.unitPrice)}</td>
        <td>${formatMoney(r.lineTotal)}${r.discount ? `<div class="helper-text" style="margin:0">less ${formatMoney(r.discount)}</div>` : ''}</td>
        <td>${r.customerName ? escapeHtml(r.customerName) : '–'}</td>
        <td>${r.servedBy ? escapeHtml(r.servedBy) : '–'}</td>
        <td>${statusTag(r.paymentStatus)}</td>
        <td><a class="btn btn-secondary btn-small" href="/receipt-print.html?saleId=${r.saleId}&from=inventory" target="_blank" rel="noopener">Receipt</a></td>
      </tr>`)
    .join('');

  const stockEmpty = document.getElementById('history-stock-empty');
  stockEmpty.hidden = stock.length > 0;
  if (!stock.length) {
    stockEmpty.innerHTML = renderEmptyState({ title: 'No stock changes', message: `Nothing recorded ${periodLabel}.` });
  }
  stockBody.innerHTML = stock
    .map((r) => `
      <tr>
        <td style="white-space:nowrap">${formatWhen(r.createdAt)}</td>
        <td>${stockWhat(r)}</td>
        <td>${r.change == null ? '–' : signed(r.change)}</td>
        <td>${r.by ? escapeHtml(r.by) : '–'}</td>
      </tr>`)
    .join('');
}

historyPeriod.addEventListener('change', () => {
  if (historyId !== null) loadHistory();
});
document.getElementById('history-close').addEventListener('click', closeHistory);

(async function init() {
  const user = await getCurrentUser();
  isOwner = !!user && user.role === 'owner';

  rowsEl.innerHTML = skeletonRows(7);

  try {
    await loadProducts();
    await loadDatalists();
  } catch (err) {
    showToast(err.message, true);
  }
})();
