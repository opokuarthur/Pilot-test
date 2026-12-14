function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

document.getElementById('print-btn').addEventListener('click', () => window.print());

(async function init() {
  const root = document.getElementById('receipt-root');
  const saleId = new URLSearchParams(window.location.search).get('saleId');

  if (!saleId) {
    root.innerHTML = '<p class="error-text">No sale specified.</p>';
    return;
  }

  try {
    const sale = await api.get(`/api/sales/${saleId}`);

    const rows = sale.items
      .map(
        (i) => `
          <tr>
            <td>${escapeHtml(i.productName)}</td>
            <td>${i.quantity}</td>
            <td>${formatMoney(i.unitPrice)}</td>
            <td>${formatMoney(i.discount)}</td>
            <td>${formatMoney(i.lineTotal)}</td>
          </tr>
        `
      )
      .join('');

    const statusLine = sale.paymentStatus !== 'paid'
      ? `<div class="row"><span>Status</span><span>${escapeHtml(sale.paymentStatus)} &middot; ${formatMoney(sale.outstanding)} outstanding</span></div>`
      : '';

    root.innerHTML = `
      <div class="print-heading">
        <h1>Receipt</h1>
        <div class="doc-meta">
          Sale #${sale.id}<br />
          ${escapeHtml(sale.createdAt)}
        </div>
      </div>

      <div class="print-parties">
        <div>
          <div class="block-label">Customer</div>
          ${sale.customerName ? escapeHtml(sale.customerName) : 'Walk-in customer'}
        </div>
        <div>
          <div class="block-label">Payment Method</div>
          ${escapeHtml(sale.paymentMethod)}
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Discount</th><th>Line Total</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="print-totals">
        <div class="row"><span>Subtotal</span><span>${formatMoney(sale.subtotal)}</span></div>
        <div class="row"><span>Discount</span><span>${formatMoney(sale.discountTotal)}</span></div>
        <div class="row grand"><span>Total</span><span>${formatMoney(sale.total)}</span></div>
        ${statusLine}
      </div>
    `;
  } catch (err) {
    root.innerHTML = `<p class="error-text">${escapeHtml(err.message)}</p>`;
  }
})();
