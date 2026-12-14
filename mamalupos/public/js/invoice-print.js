function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

document.getElementById('print-btn').addEventListener('click', () => window.print());

(async function init() {
  const root = document.getElementById('invoice-root');
  const invoiceId = new URLSearchParams(window.location.search).get('invoiceId');

  if (!invoiceId) {
    root.innerHTML = '<p class="error-text">No invoice specified.</p>';
    return;
  }

  try {
    const invoice = await api.get(`/api/invoices/${invoiceId}`);

    const rows = invoice.items
      .map(
        (i) => `
          <tr>
            <td>${escapeHtml(i.description)}</td>
            <td>${i.quantity}</td>
            <td>${formatMoney(i.unitPrice)}</td>
            <td>${formatMoney(i.discount)}</td>
            <td>${formatMoney(i.lineTotal)}</td>
          </tr>
        `
      )
      .join('');

    root.innerHTML = `
      <div class="print-heading">
        <h1>Invoice</h1>
        <div class="doc-meta">
          ${escapeHtml(invoice.invoiceNumber)}<br />
          Issued ${escapeHtml(invoice.issueDate)}${invoice.dueDate ? `<br />Due ${escapeHtml(invoice.dueDate)}` : ''}
        </div>
      </div>

      <div class="print-parties">
        <div>
          <div class="block-label">Billed To</div>
          ${escapeHtml(invoice.customerName)}
          ${invoice.customerContact ? `<br />${escapeHtml(invoice.customerContact)}` : ''}
        </div>
      </div>

      <table class="print-table">
        <thead>
          <tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Discount</th><th>Line Total</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="print-totals">
        <div class="row"><span>Subtotal</span><span>${formatMoney(invoice.subtotal)}</span></div>
        <div class="row"><span>Discount</span><span>${formatMoney(invoice.discountTotal)}</span></div>
        <div class="row grand"><span>Total</span><span>${formatMoney(invoice.total)}</span></div>
      </div>

      ${invoice.notes ? `<div class="print-notes"><strong>Notes:</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
    `;
  } catch (err) {
    root.innerHTML = `<p class="error-text">${escapeHtml(err.message)}</p>`;
  }
})();
