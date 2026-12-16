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
  sourcePicker.refresh();
}

async function refresh() {
  await Promise.all([loadItems(), loadSummary()]);
}

// ---- Add a fridge item ------------------------------------------------------

const addForm = document.getElementById('add-form');
const sourcePicker = createProductPicker({
  input: document.getElementById('add-source'),
  list: document.getElementById('add-source-options'),
  getItems: () => shopProducts,
  describe: (p) => `${escapeHtml(formatQty(p.quantity))} in shop`,
  onChoose: (product) => {
    if (!addName.value.trim()) addName.value = `${product.name} (cold)`;
    updateCostHelp();
  },
  onClear: updateCostHelp,
});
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
  const product = sourcePicker.selected;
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
    payload.sourceProductId = sourcePicker.value;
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
    sourcePicker.clear();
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
  closeCount();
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
const addStockQty = document.getElementById('add-stock-quantity');
const addStockPack = document.getElementById('add-stock-pack');
const addStockPreview = document.getElementById('add-stock-preview');
let stockSource = 'shop'; // 'shop' = take from shop stock, 'outside' = shop stock not touched
let stockUnit = 'packs';

function packWord(n) {
  return Number(n) === 1 ? 'pack' : 'packs';
}

function setChoice(groupId, attr, value) {
  document.querySelectorAll(`#${groupId} .choice`).forEach((b) => {
    const on = b.dataset[attr] === value;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
}

function stockingItem() {
  return items.find((i) => i.id === stockingId);
}

function updateStockForm() {
  const item = stockingItem();
  if (!item) return;
  const fromShop = stockSource === 'shop' && !!item.sourceProductId;
  setChoice('source-choices', 'source', stockSource);
  setChoice('unit-choices', 'unit', stockUnit);
  document.querySelectorAll('#add-stock-card .shop-only').forEach((el) => (el.hidden = !fromShop));
  document.getElementById('source-help').innerHTML = stockSource === 'shop'
    ? `Takes it out of shop stock (${escapeHtml(item.sourceProductName || 'shop product')}), so the shop number goes down.`
    : 'Shop stock stays the same. Use this for things bought separately, or already counted out of the shop.';
  document.getElementById('add-stock-qty-label').textContent = fromShop
    ? (stockUnit === 'packs' ? 'How many packs (0.5 = half a pack)' : 'How many bottles')
    : 'How many to add';
  addStockQty.step = fromShop && stockUnit === 'packs' ? '0.5' : '1';
  addStockQty.min = fromShop && stockUnit === 'packs' ? '0.5' : '1';
  updateStockPreview();
}

function updateStockPreview() {
  const item = stockingItem();
  const n = Number(addStockQty.value);
  if (!item || !(n > 0)) {
    addStockPreview.innerHTML = '';
    return;
  }
  if (stockSource === 'shop' && item.sourceProductId) {
    const size = Number(addStockPack.value);
    if (!(size > 0)) {
      addStockPreview.innerHTML = 'Enter how many bottles are in each pack.';
      return;
    }
    const bottles = stockUnit === 'packs' ? round2(n * size) : n;
    const packs = stockUnit === 'packs' ? n : round2(n / size);
    const shopBefore = item.sourceProductQuantity ?? 0;
    const shopAfter = round2(shopBefore - packs);
    addStockPreview.innerHTML =
      `Shop: ${escapeHtml(item.sourceProductName || '')} <b>${formatQty(shopBefore)} → ${formatQty(shopAfter)} ${packWord(shopAfter)}</b>` +
      (stockUnit === 'bottles' ? ` (${formatQty(n)} of ${formatQty(size)} = ${formatQty(packs)} ${packWord(packs)})` : '') +
      ` &nbsp;·&nbsp; Fridge: <b>${formatQty(item.quantity)} → ${formatQty(round2(item.quantity + bottles))}</b>` +
      (shopAfter < 0 ? ' &nbsp;<span class="warn">Not enough in the shop</span>' : '');
  } else {
    addStockPreview.innerHTML =
      `Fridge: <b>${formatQty(item.quantity)} → ${formatQty(round2(item.quantity + n))}</b> &nbsp;·&nbsp; shop stock unchanged`;
  }
}

function startAddStock(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  closeEdit();
  closeCount();
  stockingId = id;
  stockSource = item.sourceProductId ? 'shop' : 'outside';
  stockUnit = 'packs';
  document.getElementById('add-stock-title').textContent = `Add stock: ${item.name}`;
  document.getElementById('source-field').hidden = !item.sourceProductId;
  addStockQty.value = '';
  addStockPack.value = item.packSize || '';
  document.getElementById('add-stock-error').hidden = true;
  addStockCard.hidden = false;
  updateStockForm();
  addStockCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  addStockQty.focus();
}

function closeAddStock() {
  stockingId = null;
  addStockCard.hidden = true;
}

document.getElementById('source-choices').addEventListener('click', (e) => {
  const b = e.target.closest('[data-source]');
  if (!b) return;
  stockSource = b.dataset.source;
  updateStockForm();
});
document.getElementById('unit-choices').addEventListener('click', (e) => {
  const b = e.target.closest('[data-unit]');
  if (!b) return;
  stockUnit = b.dataset.unit;
  updateStockForm();
});
addStockQty.addEventListener('input', updateStockPreview);
addStockPack.addEventListener('input', updateStockPreview);
document.getElementById('add-stock-cancel').addEventListener('click', closeAddStock);

document.getElementById('add-stock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('add-stock-error');
  errorEl.hidden = true;
  const item = stockingItem();
  if (!item) return;
  const n = Number(addStockQty.value);
  if (!(n > 0)) {
    errorEl.textContent = 'Enter how many to add (more than 0).';
    errorEl.hidden = false;
    return;
  }
  const btn = document.getElementById('add-stock-submit');
  setButtonLoading(btn, true);
  try {
    let updated;
    if (stockSource === 'shop' && item.sourceProductId) {
      const payload = { fridgeItemId: item.id, packSize: addStockPack.value };
      if (stockUnit === 'packs') payload.packs = n;
      else payload.bottles = n;
      updated = await api.post('/api/fridge/move', payload);
      showToast(`Taken from the shop. ${updated.name} now has ${formatQty(updated.quantity)} in the fridge.`);
    } else {
      updated = await api.post(`/api/fridge/items/${item.id}/add-stock`, { quantity: n });
      showToast(`Added. ${updated.name} now has ${formatQty(updated.quantity)} in the fridge.`);
    }
    closeAddStock();
    await Promise.all([refresh(), loadShopProducts()]);
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- Count the fridge ----------------------------------------------------------

const countCard = document.getElementById('count-card');
const countRows = document.getElementById('count-rows');

function openCount() {
  if (!items.length) {
    showToast('Add your fridge items first (form at the bottom), then count them.', true);
    document.getElementById('add-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  closeEdit();
  closeAddStock();
  countRows.innerHTML = items
    .map((i) => `
      <tr data-id="${i.id}">
        <td><label for="count-${i.id}">${escapeHtml(i.name)}</label></td>
        <td>${formatQty(i.quantity)}</td>
        <td><input class="count-input" id="count-${i.id}" type="number" step="1" min="0" value="${formatQty(i.quantity)}" data-was="${formatQty(i.quantity)}" required /></td>
      </tr>`)
    .join('');
  document.getElementById('count-error').hidden = true;
  countCard.hidden = false;
  countCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const first = countRows.querySelector('input');
  if (first) {
    first.focus();
    first.select();
  }
}

function closeCount() {
  countCard.hidden = true;
}

countRows.addEventListener('input', (e) => {
  const input = e.target.closest('.count-input');
  if (!input) return;
  input.closest('tr').classList.toggle('count-changed', input.value !== input.dataset.was);
});
// Enter moves down the list instead of saving straight away
countRows.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.classList.contains('count-input')) return;
  const inputs = [...countRows.querySelectorAll('.count-input')];
  const next = inputs[inputs.indexOf(e.target) + 1];
  if (next) {
    e.preventDefault();
    next.focus();
    next.select();
  }
});

document.getElementById('count-open').addEventListener('click', openCount);
document.getElementById('count-cancel').addEventListener('click', closeCount);

document.getElementById('count-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('count-error');
  errorEl.hidden = true;
  const counts = [...countRows.querySelectorAll('tr')].map((tr) => ({
    id: Number(tr.dataset.id),
    quantity: tr.querySelector('input').value,
  }));
  const btn = document.getElementById('count-submit');
  setButtonLoading(btn, true);
  try {
    const result = await api.post('/api/fridge/count', { counts });
    showToast(result.changed ? `Count saved. ${result.changed} item${result.changed === 1 ? '' : 's'} updated.` : 'Count saved. Nothing changed.');
    closeCount();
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
