let packItems = [];

const itemSelect = document.getElementById('move-item');
const packsInput = document.getElementById('move-packs');
const packSizeInput = document.getElementById('move-pack-size');
const preview = document.getElementById('preview');
const costNote = document.getElementById('pv-cost');
let moveUnit = 'packs';

function setMoveUnit(unit) {
  moveUnit = unit;
  document.querySelectorAll('#move-unit .choice').forEach((b) => {
    const on = b.dataset.unit === unit;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
  document.getElementById('move-amount-label').textContent = unit === 'packs' ? 'Packs to move' : 'Bottles to move';
  document.getElementById('move-amount-help').textContent = unit === 'packs'
    ? 'Half packs are fine: 0.5, 1.5 … Or choose Bottles for part of a pack.'
    : 'For part of a pack, e.g. 7 bottles out of a pack of 12.';
  packsInput.step = unit === 'packs' ? '0.5' : '1';
  packsInput.min = unit === 'packs' ? '0.5' : '1';
  updatePreview();
}

const KIND_LABELS = {
  move: 'Moved',
  opening: 'Opening stock',
  add: 'Added stock',
  adjust: 'Count corrected',
};

function selectedItem() {
  return packItems.find((i) => i.id === Number(itemSelect.value));
}

function packWord(n) {
  return Number(n) === 1 ? 'pack' : 'packs';
}

function updatePreview() {
  const item = selectedItem();
  const amount = Number(packsInput.value);
  const packSize = Number(packSizeInput.value);
  const packs = moveUnit === 'packs' ? amount : round2(amount / packSize);
  if (!item || !(amount > 0) || !(packSize > 0)) {
    preview.hidden = true;
    costNote.textContent = '';
    return;
  }
  const shopBefore = item.sourceProductQuantity ?? 0;
  const shopAfter = round2(shopBefore - packs);
  const added = moveUnit === 'packs' ? round2(amount * packSize) : round2(amount);
  const fridgeAfter = round2(item.quantity + added);

  document.getElementById('pv-shop-name').textContent = item.sourceProductName;
  document.getElementById('pv-shop-change').innerHTML =
    `${formatQty(shopBefore)} ${packWord(shopBefore)} → <b>${formatQty(shopAfter)} ${packWord(shopAfter)}</b>` +
    (shopAfter < 0 ? ' <span class="tag tag-danger" style="margin-left:6px">Not enough in shop</span>' : '');
  document.getElementById('pv-fridge-name').textContent = item.name;
  document.getElementById('pv-fridge-change').innerHTML =
    `${formatQty(item.quantity)} → <b>${formatQty(fridgeAfter)}</b> <span class="tag tag-success" style="margin-left:6px">+${formatQty(added)}</span>`;
  preview.hidden = false;

  if (item.sourceProductCost != null) {
    const each = item.sourceProductCost / packSize;
    const profit = item.sellingPrice - each;
    costNote.textContent =
      `Cost per bottle: ${formatMoney(item.sourceProductCost)} pack ÷ ${formatQty(packSize)} = ${formatMoney(each)} · ` +
      `selling cold at ${formatMoney(item.sellingPrice)} → ${formatMoney(profit)} profit per bottle.`;
  }
}

function populateSelect() {
  const previous = itemSelect.value;
  itemSelect.innerHTML =
    '<option value="">Choose a fridge item...</option>' +
    packItems
      .map(
        (i) =>
          `<option value="${i.id}">${escapeHtml(i.name)} · from ${escapeHtml(i.sourceProductName || 'shop')} (${formatQty(i.sourceProductQuantity ?? 0)} in shop)</option>`
      )
      .join('');
  if (previous && packItems.some((i) => String(i.id) === previous)) itemSelect.value = previous;
  else if (packItems.length === 1) itemSelect.value = String(packItems[0].id);
  if (selectedItem() && !packSizeInput.value) packSizeInput.value = selectedItem().packSize || '';
}

async function loadItems() {
  const all = await api.get('/api/fridge/items');
  packItems = all.filter((i) => i.sourceProductId);
  const none = packItems.length === 0;
  document.getElementById('move-form').hidden = none;
  const emptyEl = document.getElementById('no-pack-items');
  emptyEl.hidden = !none;
  if (none) {
    emptyEl.innerHTML = renderEmptyState({
      title: 'No drinks linked to a shop pack yet',
      message: 'On the <a href="/fridge-stock.html">Fridge Stock</a> tab, add a fridge item that comes from a pack from the shop.',
      icon: FRIDGE_ICON,
    });
  }
  populateSelect();
  updatePreview();
}

function changeTag(n, unit) {
  if (n == null) return '–';
  const cls = n < 0 ? 'tag-warning' : 'tag-success';
  return `<span class="tag ${cls}">${n > 0 ? '+' : ''}${formatQty(n)}${unit ? ' ' + unit : ''}</span>`;
}

async function loadMovements() {
  const rows = await api.get('/api/fridge/movements?limit=30');
  const emptyEl = document.getElementById('movements-empty');
  emptyEl.hidden = rows.length > 0;
  if (!rows.length) {
    emptyEl.innerHTML = renderEmptyState({ title: 'No moves yet', message: 'Moves and stock changes will show up here.' });
  }
  document.getElementById('movement-rows').innerHTML = rows
    .map((m) => {
      const what = m.kind === 'move'
        ? `Moved ${formatQty(m.quantityChange)} bottles (${formatQty(m.packs)} ${packWord(m.packs)}) · ${escapeHtml(m.sourceProductName)} (${formatQty(m.packSize)} per pack)`
        : `${KIND_LABELS[m.kind] || m.kind} · ${escapeHtml(m.fridgeProductName)}`;
      const shop = m.kind === 'move' ? changeTag(-m.packs, packWord(m.packs)) : '–';
      return `
        <tr>
          <td>${formatWhen(m.createdAt)}</td>
          <td>${escapeHtml(m.userName)}</td>
          <td>${what}</td>
          <td>${shop}</td>
          <td>${changeTag(m.quantityChange)} <span class="helper-text">now ${formatQty(m.quantityAfter)}</span></td>
        </tr>`;
    })
    .join('');
}

itemSelect.addEventListener('change', () => {
  const item = selectedItem();
  packSizeInput.value = item && item.packSize ? item.packSize : '';
  updatePreview();
});
packsInput.addEventListener('input', updatePreview);
document.getElementById('move-unit').addEventListener('click', (e) => {
  const b = e.target.closest('[data-unit]');
  if (b) setMoveUnit(b.dataset.unit);
});
packSizeInput.addEventListener('input', updatePreview);

document.getElementById('move-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('move-error');
  errorEl.hidden = true;
  const btn = document.getElementById('move-submit');
  setButtonLoading(btn, true);
  try {
    const payload = { fridgeItemId: itemSelect.value, packSize: packSizeInput.value };
    if (moveUnit === 'packs') payload.packs = packsInput.value;
    else payload.bottles = packsInput.value;
    const item = await api.post('/api/fridge/move', payload);
    showToast(`Moved. ${item.name} now has ${formatQty(item.quantity)} in the fridge.`);
    packsInput.value = moveUnit === 'packs' ? '1' : '';
    await Promise.all([loadItems(), loadMovements()]);
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

(async function init() {
  document.getElementById('movement-rows').innerHTML = skeletonRows(5, 3);
  try {
    await Promise.all([loadItems(), loadMovements()]);
  } catch (err) {
    showToast(err.message, true);
  }
})();
