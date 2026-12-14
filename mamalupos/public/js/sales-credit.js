const rowsEl = document.getElementById('credit-rows');
const emptyState = document.getElementById('empty-state');

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

async function loadCredit() {
  const data = await api.get('/api/sales/credit');

  document.getElementById('stat-total-outstanding').textContent = formatMoney(data.totalOutstanding);
  document.getElementById('stat-credit-count').textContent = data.activeCreditSales;
  document.getElementById('stat-partial-count').textContent = data.partialPayments;

  emptyState.hidden = data.sales.length > 0;
  if (data.sales.length === 0) {
    emptyState.innerHTML = renderEmptyState({ title: 'All settled up', message: 'No outstanding credit or partial payments right now.' });
  }

  rowsEl.innerHTML = data.sales
    .map(
      (s) => `
        <tr>
          <td>${escapeHtml(s.createdAt)}</td>
          <td>${escapeHtml(s.customerName || '')}</td>
          <td>${escapeHtml(s.itemsSummary)}</td>
          <td><span class="tag low-stock">${escapeHtml(s.paymentStatus)}</span></td>
          <td>${formatMoney(s.total)}</td>
          <td>${formatMoney(s.amountPaid)}</td>
          <td>${formatMoney(s.outstanding)}</td>
          <td>
            <form class="collect-form" data-id="${s.id}" style="display:flex; gap:6px; align-items:center">
              <input type="number" step="0.01" min="0.01" max="${s.outstanding}" placeholder="Amount" style="width:100px" required />
              <button type="submit" class="btn btn-primary btn-small">Collect</button>
            </form>
          </td>
        </tr>
      `
    )
    .join('');
}

rowsEl.addEventListener('submit', async (e) => {
  if (!e.target.classList.contains('collect-form')) return;
  e.preventDefault();

  const form = e.target;
  const id = form.dataset.id;
  const input = form.querySelector('input');
  const amount = Number(input.value);

  try {
    await api.post(`/api/sales/${id}/collect`, { amount });
    showToast('Payment collected.');
    await loadCredit();
  } catch (err) {
    showToast(err.message, true);
  }
});

(async function init() {
  rowsEl.innerHTML = skeletonRows(8);
  try {
    await loadCredit();
  } catch (err) {
    showToast(err.message, true);
  }
})();
