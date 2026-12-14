let products = [];
let editingId = null;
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

async function loadProducts(query = '') {
  const url = query ? `/api/inventory?q=${encodeURIComponent(query)}` : '/api/inventory';
  products = await api.get(url);
  renderRows();
}

async function loadDatalists() {
  const categories = await api.get('/api/inventory/categories');
  knownCategoriesList.innerHTML = categories.map((c) => `<option value="${escapeHtml(c)}">`).join('');

  const names = [...new Set(products.map((p) => p.name))];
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
            <button class="btn btn-secondary btn-small" data-edit="${p.id}">Edit</button>
            ${isOwner ? `<button class="btn btn-danger btn-small" data-delete="${p.id}">Delete</button>` : ''}
          </td>`;
      return `
        <tr>
          <td>${escapeHtml(p.name)}</td>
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

function populateRestockSelect() {
  const select = document.getElementById('restock-product');
  if (!select) return;
  select.innerHTML =
    '<option value="">Choose a product...</option>' +
    products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${p.quantity} in stock)</option>`).join('');
}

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
    await loadProducts(searchInput.value);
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
      await loadProducts(searchInput.value);
      await loadDatalists();
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

let searchTimeout;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => loadProducts(searchInput.value), 200);
});

document.getElementById('restock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const restockError = document.getElementById('restock-error');
  restockError.hidden = true;

  const productId = document.getElementById('restock-product').value;
  const quantity = document.getElementById('restock-quantity').value;

  if (!productId) {
    restockError.textContent = 'Choose a product first.';
    restockError.hidden = false;
    return;
  }

  const restockSubmitBtn = e.target.querySelector('button[type="submit"]');
  setButtonLoading(restockSubmitBtn, true);
  try {
    await api.post(`/api/inventory/${productId}/restock`, { quantity });
    showToast('Stock added.');
    document.getElementById('restock-quantity').value = '';
    await loadProducts(searchInput.value);
    populateRestockSelect();
  } catch (err) {
    restockError.textContent = err.message;
    restockError.hidden = false;
  } finally {
    setButtonLoading(restockSubmitBtn, false);
  }
});

(async function init() {
  const user = await getCurrentUser();
  isOwner = !!user && user.role === 'owner';

  rowsEl.innerHTML = skeletonRows(7);

  try {
    await loadProducts();
    await loadDatalists();
    populateRestockSelect();
  } catch (err) {
    showToast(err.message, true);
  }
})();
