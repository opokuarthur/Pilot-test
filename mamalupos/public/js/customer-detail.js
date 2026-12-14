function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

(async function init() {
  const id = new URLSearchParams(window.location.search).get('id');
  if (!id) {
    document.getElementById('customer-name').textContent = 'No customer specified';
    return;
  }

  try {
    const customer = await api.get(`/api/customers/${id}`);

    document.title = `${customer.name} | Mamalu Ventures`;
    document.getElementById('customer-name').textContent = customer.name;
    document.getElementById('customer-meta').textContent = customer.phone
      ? `${customer.phone}${customer.notes ? ' · ' + customer.notes : ''}`
      : customer.notes || '';

    const totalSales = customer.sales.reduce((sum, s) => sum + s.total, 0);
    const outstanding = customer.sales.reduce((sum, s) => sum + s.outstanding, 0);
    document.getElementById('stat-total-sales').textContent = formatMoney(totalSales);
    document.getElementById('stat-outstanding').textContent = formatMoney(outstanding);

    const salesRows = document.getElementById('sales-rows');
    const salesEmpty = document.getElementById('sales-empty');
    salesEmpty.hidden = customer.sales.length > 0;
    if (customer.sales.length === 0) {
      salesEmpty.innerHTML = renderEmptyState({ title: 'No sales yet', message: 'Sales for this customer will show up here.' });
    }
    salesRows.innerHTML = customer.sales
      .map(
        (s) => `
          <tr>
            <td>${escapeHtml(s.createdAt)}</td>
            <td>${escapeHtml(s.itemsSummary)}</td>
            <td><span class="tag${s.paymentStatus === 'paid' ? '' : ' low-stock'}">${escapeHtml(s.paymentStatus)}</span></td>
            <td>${formatMoney(s.total)}</td>
            <td>${formatMoney(s.amountPaid)}</td>
            <td>${formatMoney(s.outstanding)}</td>
          </tr>
        `
      )
      .join('');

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
  } catch (err) {
    showToast(err.message, true);
  }
})();
