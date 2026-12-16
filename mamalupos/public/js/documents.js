function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* --- Receipts --- */
const receiptSearch = document.getElementById('receipt-search');
const receiptRows = document.getElementById('receipt-rows');
const receiptEmpty = document.getElementById('receipt-empty');

async function loadReceipts(query = '') {
  const url = query ? `/api/sales?q=${encodeURIComponent(query)}` : '/api/sales';
  const sales = await api.get(url);
  receiptEmpty.hidden = sales.length > 0;
  if (sales.length === 0) {
    receiptEmpty.innerHTML = renderEmptyState({ title: 'No sales yet', message: 'Receipts appear here once a sale is recorded.' });
  }

  receiptRows.innerHTML = sales
    .map(
      (s) => `
        <tr>
          <td>${escapeHtml(s.createdAt)}</td>
          <td>${escapeHtml(s.itemsSummary)}</td>
          <td>${s.customerName ? escapeHtml(s.customerName) : '–'}</td>
          <td><span class="tag${s.paymentStatus === 'paid' ? '' : ' low-stock'}">${escapeHtml(s.paymentStatus)}</span></td>
          <td>${formatMoney(s.total)}</td>
          <td><a class="btn btn-secondary btn-small" href="/receipt-print.html?saleId=${s.id}&from=documents" target="_blank" rel="noopener">Print Receipt</a></td>
        </tr>
      `
    )
    .join('');
}

let searchTimeout;
receiptSearch.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => loadReceipts(receiptSearch.value), 200);
});

/* --- Invoices --- */
const invoiceRows = document.getElementById('invoice-rows');
const invoiceEmpty = document.getElementById('invoice-empty');

async function loadInvoices() {
  const invoices = await api.get('/api/invoices');
  invoiceEmpty.hidden = invoices.length > 0;
  if (invoices.length === 0) {
    invoiceEmpty.innerHTML = renderEmptyState({ title: 'No invoices yet', message: 'Create one with the New Invoice button above.' });
  }

  invoiceRows.innerHTML = invoices
    .map(
      (inv) => `
        <tr>
          <td>${escapeHtml(inv.invoiceNumber)}</td>
          <td>${escapeHtml(inv.customerName)}</td>
          <td>${escapeHtml(inv.issueDate)}</td>
          <td>${inv.dueDate ? escapeHtml(inv.dueDate) : '–'}</td>
          <td>${formatMoney(inv.total)}</td>
          <td>
            <a class="btn btn-secondary btn-small" href="/invoice-print.html?invoiceId=${inv.id}" target="_blank" rel="noopener">View / Print</a>
            <button class="btn btn-danger btn-small" data-delete="${inv.id}">Delete</button>
          </td>
        </tr>
      `
    )
    .join('');
}

invoiceRows.addEventListener('click', async (e) => {
  const id = e.target.dataset.delete;
  if (!id) return;
  const ok = await confirmDialog({
    title: 'Delete invoice',
    message: 'Delete this invoice? This cannot be undone.',
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return;

  try {
    await api.delete(`/api/invoices/${id}`);
    showToast('Invoice deleted.');
    await loadInvoices();
  } catch (err) {
    showToast(err.message, true);
  }
});

/* --- Reports --- */
const reportPeriod = document.getElementById('report-period');
const reportFromField = document.getElementById('report-from-field');
const reportToField = document.getElementById('report-to-field');
const reportFrom = document.getElementById('report-from');
const reportTo = document.getElementById('report-to');
const salesReportLink = document.getElementById('sales-report-link');
const financialReportLink = document.getElementById('financial-report-link');

function currentReportRange() {
  const today = new Date();
  const period = reportPeriod.value;

  if (period === 'all') return { from: '', to: '' };

  if (period === 'this-month') {
    const from = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: isoDate(from), to: isoDate(today) };
  }

  if (period === 'last-month') {
    const from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const to = new Date(today.getFullYear(), today.getMonth(), 0);
    return { from: isoDate(from), to: isoDate(to) };
  }

  return { from: reportFrom.value, to: reportTo.value };
}

async function loadReport(isOwner) {
  reportFromField.hidden = reportPeriod.value !== 'custom';
  reportToField.hidden = reportPeriod.value !== 'custom';

  const { from, to } = currentReportRange();
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const qs = params.toString() ? `?${params.toString()}` : '';

  salesReportLink.href = `/api/sales/export${qs}`;
  document.getElementById('stock-report-link').href = `/api/inventory/report.xlsx${qs}`;
  if (!isOwner) return;

  financialReportLink.href = `/api/reports/financial/export${qs}`;

  const report = await api.get(`/api/reports/financial${qs}`);
  document.getElementById('report-revenue').textContent = formatMoney(report.revenue);
  document.getElementById('report-cogs').textContent = formatMoney(report.costOfGoods);
  document.getElementById('report-expenses').textContent = formatMoney(report.operatingExpenses);
  document.getElementById('report-profit').textContent = formatMoney(report.profit);
}

let reportsOwnerOnly = false;
reportPeriod.addEventListener('change', () => loadReport(reportsOwnerOnly).catch((err) => showToast(err.message, true)));
reportFrom.addEventListener('change', () => loadReport(reportsOwnerOnly).catch((err) => showToast(err.message, true)));
reportTo.addEventListener('change', () => loadReport(reportsOwnerOnly).catch((err) => showToast(err.message, true)));

(async function init() {
  const user = await getCurrentUser();
  reportsOwnerOnly = !!user && user.role === 'owner';
  document.getElementById('owner-only-reports').hidden = !reportsOwnerOnly;
  document.getElementById('reports-denied-note').hidden = reportsOwnerOnly;

  receiptRows.innerHTML = skeletonRows(6);
  invoiceRows.innerHTML = skeletonRows(6);

  try {
    await Promise.all([loadReceipts(), loadInvoices(), loadReport(reportsOwnerOnly)]);
  } catch (err) {
    showToast(err.message, true);
  }
})();
