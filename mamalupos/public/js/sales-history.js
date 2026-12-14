const searchInput = document.getElementById('search');
const fromDateInput = document.getElementById('from-date');
const toDateInput = document.getElementById('to-date');
const statusFilter = document.getElementById('status-filter');
const channelFilter = document.getElementById('channel-filter');
const exportLink = document.getElementById('export-link');
const rowsEl = document.getElementById('sales-rows');
const emptyState = document.getElementById('empty-state');

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function currentFilters() {
  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set('q', searchInput.value.trim());
  if (fromDateInput.value) params.set('from', fromDateInput.value);
  if (toDateInput.value) params.set('to', toDateInput.value);
  if (statusFilter.value) params.set('status', statusFilter.value);
  if (channelFilter.value) params.set('channel', channelFilter.value);
  return params;
}

function statusTagClass(status) {
  return status === 'paid' ? 'tag' : 'tag low-stock';
}

let isOwner = false;

async function loadSales() {
  const params = currentFilters();
  exportLink.href = '/api/sales/export' + (params.toString() ? `?${params.toString()}` : '');

  const sales = await api.get('/api/sales' + (params.toString() ? `?${params.toString()}` : ''));
  emptyState.hidden = sales.length > 0;
  if (sales.length === 0) {
    emptyState.innerHTML = renderEmptyState({ title: 'No sales match these filters', message: 'Try widening the date range or clearing filters.' });
  }

  rowsEl.innerHTML = sales
    .map(
      (s) => `
        <tr>
          <td>${escapeHtml(s.createdAt)}</td>
          <td>${s.channel === 'fridge' ? '<span class="tag tag-fridge">Fridge</span>' : '<span class="tag tag-neutral">Shop</span>'}</td>
          <td>${escapeHtml(s.itemsSummary)}</td>
          <td>${escapeHtml(s.paymentMethod)}</td>
          <td><span class="${statusTagClass(s.paymentStatus)}">${escapeHtml(s.paymentStatus)}</span></td>
          <td>${s.customerName ? escapeHtml(s.customerName) : '–'}</td>
          <td>${formatMoney(s.total)}</td>
          <td>${formatMoney(s.amountPaid)}</td>
          <td>${formatMoney(s.outstanding)}</td>
          ${isOwner ? `<td><button class="btn btn-danger btn-small" data-delete="${s.id}">Delete</button></td>` : ''}
        </tr>
      `
    )
    .join('');
}

rowsEl.addEventListener('click', async (e) => {
  const id = e.target.dataset.delete;
  if (!id) return;
  const ok = await confirmDialog({
    title: 'Delete sale',
    message: `Delete sale #${id}? This restocks its items and cannot be undone.`,
    confirmLabel: 'Delete Sale',
    danger: true,
  });
  if (!ok) return;

  try {
    await api.delete(`/api/sales/${id}`);
    showToast('Sale deleted and items restocked.');
    await loadSales();
  } catch (err) {
    showToast(err.message, true);
  }
});

let searchTimeout;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(loadSales, 200);
});
fromDateInput.addEventListener('change', loadSales);
toDateInput.addEventListener('change', loadSales);
statusFilter.addEventListener('change', loadSales);
channelFilter.addEventListener('change', loadSales);

(async function init() {
  const user = await getCurrentUser();
  isOwner = !!user && user.role === 'owner';
  document.getElementById('action-header').hidden = !isOwner;

  rowsEl.innerHTML = skeletonRows(isOwner ? 10 : 9);
  try {
    await loadSales();
  } catch (err) {
    showToast(err.message, true);
  }
})();
