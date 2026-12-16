function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const customerId = new URLSearchParams(window.location.search).get('id');
let isOwner = false;
let customer = null;

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatWhen(value, withTime = true) {
  const d = new Date(String(value).replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return escapeHtml(value);
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  return withTime ? `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}` : date;
}

function renderSales() {
  const salesRows = document.getElementById('sales-rows');
  const salesEmpty = document.getElementById('sales-empty');
  salesEmpty.hidden = customer.sales.length > 0;
  if (customer.sales.length === 0) {
    salesEmpty.innerHTML = renderEmptyState({ title: 'No sales yet', message: 'Sales for this customer will show up here.' });
  }
  salesRows.innerHTML = customer.sales
    .map((s) => {
      const opening = s.kind === 'opening_balance';
      const collect = s.paymentStatus !== 'paid'
        ? `<form class="collect-form" data-id="${s.id}" style="display:flex; gap:6px; align-items:center">
             <input type="number" step="0.01" min="0.01" max="${s.outstanding}" placeholder="Amount" style="width:90px" required aria-label="Amount collected" />
             <button type="submit" class="btn btn-primary btn-small">Collect</button>
           </form>`
        : '';
      const remove = opening && isOwner
        ? `<button type="button" class="btn btn-danger btn-small" data-delete-opening="${s.id}">Delete</button>`
        : '';
      return `
        <tr>
          <td style="white-space:nowrap">${formatWhen(s.createdAt, !opening)}</td>
          <td>${opening ? '<span class="tag">From before</span> ' : ''}${escapeHtml(opening ? (s.itemsSummary.replace(/^Opening balance ?/, '').replace(/^\((.*)\)$/, '$1') || 'Opening balance') : s.itemsSummary)}</td>
          <td><span class="tag${s.paymentStatus === 'paid' ? '' : ' low-stock'}">${escapeHtml(s.paymentStatus)}</span></td>
          <td>${formatMoney(s.total)}</td>
          <td>${formatMoney(s.amountPaid)}</td>
          <td>${formatMoney(s.outstanding)}</td>
          <td><div style="display:flex; gap:6px; align-items:center">${collect}${remove}</div></td>
        </tr>`;
    })
    .join('');
}

async function load() {
  customer = await api.get(`/api/customers/${customerId}`);

  document.title = `${customer.name} | Mamalu Ventures`;
  document.getElementById('customer-name').textContent = customer.name;
  document.getElementById('customer-meta').textContent = customer.phone
    ? `${customer.phone}${customer.notes ? ' · ' + customer.notes : ''}`
    : customer.notes || '';

  const realSales = customer.sales.filter((s) => s.kind !== 'opening_balance');
  const openings = customer.sales.filter((s) => s.kind === 'opening_balance');
  const totalSales = realSales.reduce((sum, s) => sum + s.total, 0);
  const outstanding = customer.sales.reduce((sum, s) => sum + s.outstanding, 0);
  const openingLeft = openings.reduce((sum, s) => sum + s.outstanding, 0);
  document.getElementById('stat-total-sales').textContent = formatMoney(totalSales);
  document.getElementById('stat-outstanding').textContent = formatMoney(outstanding);
  document.getElementById('stat-outstanding-hint').textContent =
    openingLeft > 0 ? `includes ${formatMoney(openingLeft)} owed from before` : '';

  renderSales();

  const invoiceRows = document.getElementById('invoice-rows');
  const invoiceEmpty = document.getElementById('invoice-empty');
  invoiceEmpty.hidden = customer.invoices.length > 0;
  if (customer.invoices.length === 0) {
    invoiceEmpty.innerHTML = renderEmptyState({ title: 'No invoices yet', message: 'Invoices for this customer will show up here.' });
  }
  invoiceRows.innerHTML = customer.invoices
    .map(
      (inv) => `
        <tr>
          <td>${escapeHtml(inv.invoiceNumber)}</td>
          <td>${escapeHtml(inv.issueDate)}</td>
          <td>${formatMoney(inv.total)}</td>
          <td><a class="btn btn-secondary btn-small" href="/invoice-print.html?invoiceId=${inv.id}" target="_blank" rel="noopener">View / Print</a></td>
        </tr>
      `
    )
    .join('');
}

document.getElementById('opening-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('opening-error');
  errorEl.hidden = true;
  const amount = Number(document.getElementById('opening-amount').value);
  const date = document.getElementById('opening-date').value;
  const note = document.getElementById('opening-note').value.trim();
  if (!(amount > 0)) {
    errorEl.textContent = 'Enter the amount they owe (more than ¢0).';
    errorEl.hidden = false;
    return;
  }
  if (date && date > todayIso()) {
    errorEl.textContent = 'The date cannot be in the future.';
    errorEl.hidden = false;
    return;
  }

  const btn = document.getElementById('opening-submit');
  setButtonLoading(btn, true);
  try {
    await api.post(`/api/customers/${customerId}/opening-balance`, { amount, date: date || undefined, note: note || undefined });
    showToast(`${formatMoney(amount)} added to ${customer.name}'s balance.`);
    e.target.reset();
    await load();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

const salesRowsEl = document.getElementById('sales-rows');

salesRowsEl.addEventListener('submit', async (e) => {
  if (!e.target.classList.contains('collect-form')) return;
  e.preventDefault();
  const amount = Number(e.target.querySelector('input').value);
  try {
    await api.post(`/api/sales/${e.target.dataset.id}/collect`, { amount });
    showToast(`Collected ${formatMoney(amount)}.`);
    await load();
  } catch (err) {
    showToast(err.message, true);
  }
});

salesRowsEl.addEventListener('click', async (e) => {
  const id = e.target.dataset.deleteOpening;
  if (!id) return;
  const row = customer.sales.find((s) => s.id === Number(id));
  if (!row) return;
  const ok = await confirmDialog({
    title: 'Delete money owed from before',
    message: `Remove the ${formatMoney(row.total)} opening balance from ${customer.name}?` +
      (row.amountPaid > 0 ? ` ${formatMoney(row.amountPaid)} was already collected on it and will be removed too.` : ''),
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;
  try {
    await api.delete(`/api/sales/${id}`);
    showToast('Opening balance deleted.');
    await load();
  } catch (err) {
    showToast(err.message, true);
  }
});

(async function init() {
  if (!customerId) {
    document.getElementById('customer-name').textContent = 'No customer specified';
    document.getElementById('opening-card').hidden = true;
    return;
  }
  document.getElementById('opening-date').max = todayIso();
  try {
    const user = await getCurrentUser();
    isOwner = !!user && user.role === 'owner';
    await load();
    if (window.location.hash === '#opening') {
      document.getElementById('opening-card').scrollIntoView({ block: 'start' });
      document.getElementById('opening-amount').focus();
    }
  } catch (err) {
    showToast(err.message, true);
  }
})();
