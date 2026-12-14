let items = [];
let shopProducts = [];
let isOwner = false;
let addMode = 'pack';
let editingId = null;
let stockingId = null;

const rowsEl = document.getElementById('item-rows');

function stockTag(qty) {
  if (qty <= 0) return '<span class="tag tag-danger">Out of stock</span>';
  if (qty <= 5) return `<span class="tag tag-warning">${formatQty(qty)} &middot; Low</span>`;
  return `<span class="tag tag-success">${formatQty(qty)} in fridge</span>`;
}

function renderRows() {
  const emptyEl = document.getElementById('items-empty');
  emptyEl.hidden = items.length > 0;
  if (!items.length) {
    emptyEl.innerHTML = renderEmptyState({
      title: 'No fridge items yet',
      message: 'Add the drinks and snacks you keep in the fridge using the form below.',
      icon: FRIDGE_ICON,
    });
  }
  rowsEl.innerHTML = items
    .map((i) => {
      const from = i.sourceProductId
        ? `${escapeHtml(i.sourceProductName || 'Shop product')} &middot; ${formatQty(i.packSize)} per pack`
        : '<span class="tag tag-neutral">Added directly</span>';
      return `
        <tr>
          <td>${escapeHtml(i.name)}</td>
          <td>${from}</td>
          <td>${formatMoney(i.costPrice)}</td>
          <td>${formatMoney(i.sellingPrice)}</td>
          <td>${stockTag(i.quantity)}</td>
          <td style="white-space:nowrap">
            <button type="button" class="btn btn-secondary btn-small" data-edit="${i.id}">Edit</button>
            <button type="button" class="btn btn-secondary btn-small" data-stock="${i.id}">Add stock</button>
            ${isOwner ? `<button type="button" class="btn btn-danger btn-small" data-delete="${i.id}">Delete</button>` : ''}
          </td>
        </tr>`;
    })
    .join('');
}

async function loadItems() {
  items = await api.get('/api/fridge/items');
  renderRows();
}

async function loadSummary() {
  const s = await api.get('/api/fridge/summary');
  document.getElementById('stat-pieces').textContent = formatQty(s.piecesInFridge);
  const notes = [`${s.itemCount} item${s.itemCount === 1 ? '' : 's'}`];
  if (s.lowStockCount) notes.push(`${s.lowStockCount} running low`);
  if (s.outOfStockCount) notes.push(`${s.outOfStockCount} out of stock`);
  document.getElementById('stat-items-hint').textContent = notes.join(' · ');
  document.getElementById('stat-value').textContent = formatMoney(s.stockValue);
  document.getElementById('stat-month').textContent = formatMoney(s.salesThisMonth);
}

async function loadShopProducts() {
  shopProducts = await api.get('/api/inventory');
  document.getElementById('add-source').innerHTML =
    '<option value="">Choose a shop product...</option>' +
    shopProducts
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${formatQty(p.quantity)} in shop)</option>`)
      .join('');
}

async function refresh() {
  await Promise.all([loadItems(), loadSummary()]);
}

// ---- Add a fridge item ------------------------------------------------------

const addForm = document.getElementById('add-form');
const addSource = document.getElementById('add-source');
const addPack = document.getElementById('add-pack');
const addName = document.getElementById('add-name');
const addCost = document.getElementById('add-cost');
const addCostHelp = document.getElementById('add-cost-help');

function setAddMode(mode) {
  addMode = mode;
  document.querySelectorAll('#mode-choices .choice').forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
  document.querySelectorAll('.pack-only').forEach((el) => (el.hidden = mode !== 'pack'));
  document.querySelectorAll('.direct-only').forEach((el) => (el.hidden = mode !== 'direct'));
  addName.placeholder = mode === 'pack' ? 'e.g. Voltic 750ml (cold)' : 'e.g. Plantain Chips';
  updateCostHelp();
}

function updateCostHelp() {
  if (addMode === 'direct') {
    addCost.disabled = false;
    addCost.required = true;
    addCostHelp.textContent = 'What you paid for one.';
    return;
  }
  addCost.disabled = true;
  addCost.required = false;
  const product = shopProducts.find((p) => p.id === Number(addSource.value));
  const pack = Number(addPack.value);
  if (product && pack > 0) {
    addCost.value = round2(product.costPrice / pack).toFixed(2);
    addCostHelp.textContent = `Worked out for you: ${formatMoney(product.costPrice)} ÷ ${formatQty(pack)}.`;
  } else {
    addCost.value = '';
    addCostHelp.textContent = 'Worked out for you from the pack cost.';
  }
}

document.getElementById('mode-choices').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mode]');
  if (btn) setAddMode(btn.dataset.mode);
});

addSource.addEventListener('change', () => {
  const product = shopProducts.find((p) => p.id === Number(addSource.value));
  if (product && !addName.value.trim()) addName.value = `${product.name} (cold)`;
  updateCostHelp();
});
addPack.addEventListener('input', updateCostHelp);

addForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('add-error');
  errorEl.hidden = true;

  const payload = {
    mode: addMode,
    name: addName.value,
    sellingPrice: document.getElementById('add-price').value,
    openingStock: document.getElementById('add-opening').value || 0,
  };
  if (addMode === 'pack') {
    payload.sourceProductId = addSource.value;
    payload.packSize = addPack.value;
  } else {
    payload.costPrice = addCost.value;
    payload.category = document.getElementById('add-category').value || null;
  }

  const btn = document.getElementById('add-submit');
  setButtonLoading(btn, true);
  try {
    await api.post('/api/fridge/items', payload);
    showToast('Fridge item added.');
    addForm.reset();
    setAddMode(addMode);
    await refresh();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- Edit -------------------------------------------------------------------

const editCard = document.getElementById('edit-card');

function startEdit(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  closeAddStock();
  editingId = id;
  document.getElementById('edit-title').textContent = `Edit ${item.name}`;
  document.getElementById('edit-name').value = item.name;
  document.getElementById('edit-price').value = item.sellingPrice;
  document.getElementById('edit-cost').value = item.costPrice;
  document.getElementById('edit-quantity').value = formatQty(item.quantity);
  document.getElementById('edit-pack-field').hidden = !item.sourceProductId;
  document.getElementById('edit-pack').value = item.packSize || '';
  document.getElementById('edit-error').hidden = true;
  editCard.hidden = false;
  editCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeEdit() {
  editingId = null;
  editCard.hidden = true;
}

document.getElementById('edit-cancel').addEventListener('click', closeEdit);

document.getElementById('edit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('edit-error');
  errorEl.hidden = true;
  const item = items.find((i) => i.id === editingId);
  const payload = {
    name: document.getElementById('edit-name').value,
    sellingPrice: document.getElementById('edit-price').value,
    costPrice: document.getElementById('edit-cost').value,
    quantity: document.getElementById('edit-quantity').value,
  };
  if (item && item.sourceProductId) payload.packSize = document.getElementById('edit-pack').value;

  const btn = document.getElementById('edit-submit');
  setButtonLoading(btn, true);
  try {
    await api.put(`/api/fridge/items/${editingId}`, payload);
    showToast('Fridge item updated.');
    closeEdit();
    await refresh();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- Add stock ----------------------------------------------------------------

const addStockCard = document.getElementById('add-stock-card');

function startAddStock(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  closeEdit();
  stockingId = id;
  document.getElementById('add-stock-title').textContent = `Add stock: ${item.name}`;
  document.getElementById('add-stock-help').innerHTML = item.sourceProductId
    ? `For loose bottles. To move whole or half packs from the shop, use <a href="/fridge-move.html">Move to Fridge</a> so shop stock goes down too.`
    : `Now ${formatQty(item.quantity)} in the fridge.`;
  document.getElementById('add-stock-quantity').value = '';
  document.getElementById('add-stock-error').hidden = true;
  addStockCard.hidden = false;
  addStockCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('add-stock-quantity').focus();
}

function closeAddStock() {
  stockingId = null;
  addStockCard.hidden = true;
}

document.getElementById('add-stock-cancel').addEventListener('click', closeAddStock);

document.getElementById('add-stock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('add-stock-error');
  errorEl.hidden = true;
  const btn = document.getElementById('add-stock-submit');
  setButtonLoading(btn, true);
  try {
    await api.post(`/api/fridge/items/${stockingId}/add-stock`, {
      quantity: document.getElementById('add-stock-quantity').value,
    });
    showToast('Stock added.');
    closeAddStock();
    await refresh();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- Row buttons -------------------------------------------------------------

rowsEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.edit) startEdit(Number(btn.dataset.edit));
  if (btn.dataset.stock) startAddStock(Number(btn.dataset.stock));
  if (btn.dataset.delete) {
    const item = items.find((i) => i.id === Number(btn.dataset.delete));
    if (!item) return;
    const ok = await confirmDialog({
      title: 'Delete fridge item',
      message: `Delete "${item.name}" from the fridge list? Past sales stay in the records.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/api/fridge/items/${item.id}`);
      showToast('Fridge item deleted.');
      if (editingId === item.id) closeEdit();
      if (stockingId === item.id) closeAddStock();
      await refresh();
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

(async function init() {
  const user = await getCurrentUser();
  isOwner = !!user && user.role === 'owner';
  rowsEl.innerHTML = skeletonRows(6, 3);
  setAddMode('pack');
  try {
    await Promise.all([refresh(), loadShopProducts()]);
  } catch (err) {
    showToast(err.message, true);
  }
})();
