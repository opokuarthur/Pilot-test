// Shop details printed at the top of every receipt.
const SHOP = {
  name: 'MAMALU VENTURES',
  address: 'Old Estate, SDA Junction, Koforidua',
  phone: '0541040606',
};

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** 1234.5 -> "1,234.50" (the ¢ sign goes on the total only, like a till slip). */
function amount(n) {
  return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function qty(n) {
  return String(Math.round((Number(n) + Number.EPSILON) * 100) / 100);
}

/** Sales are saved in UTC; show the shop's local date and time, day first. */
function formatDateTime(value) {
  const d = new Date(value.replace(' ', 'T') + 'Z');
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function paymentLabel(method) {
  return { cash: 'Cash', 'mobile money': 'Mobile Money', 'bank transfer': 'Bank Transfer' }[method] || 'Other';
}

// ---- Barcode (Code 39) of the receipt number, so it can be scanned or typed in later ----
const CODE39 = {
  0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw',
  5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  '*': 'nwnnwnwnn',
};

function barcodeSvg(text) {
  const NARROW = 1;
  const WIDE = 3;
  const rects = [];
  let x = 10; // quiet zone
  for (const ch of `*${text}*`) {
    const pattern = CODE39[ch];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === 'w' ? WIDE : NARROW;
      if (i % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${w}" height="40"/>`);
      x += w;
    }
    x += NARROW; // gap between characters
  }
  const width = x + 9;
  return `<svg class="tr-barcode" viewBox="0 0 ${width} 40" preserveAspectRatio="none" role="img" aria-label="Barcode ${text}">${rects.join('')}</svg>`;
}

function divider() {
  return '<div class="tr-divider" aria-hidden="true"></div>';
}

function row(label, value, cls = '') {
  return `<div class="tr-row ${cls}"><span>${label}</span><span>${value}</span></div>`;
}

function renderReceipt(sale) {
  const number = String(sale.id).padStart(6, '0');
  const when = formatDateTime(sale.createdAt);
  const paid = sale.paymentStatus === 'paid';
  const title = !paid ? 'CREDIT RECEIPT' : sale.paymentMethod === 'cash' ? 'CASH RECEIPT' : 'SALES RECEIPT';

  const lines = sale.items
    .map((i) => `
      <div class="tr-item">
        <div class="tr-row"><span class="tr-name">${escapeHtml(i.productName)}</span><span>${amount(i.lineTotal)}</span></div>
        <div class="tr-sub">${qty(i.quantity)} x ${amount(i.unitPrice)}${i.discount > 0 ? ` &nbsp;less ${amount(i.discount)}` : ''}</div>
      </div>`)
    .join('');

  // Cash handed over and change, when the cashier entered it.
  const cashRows = sale.cashGiven != null
    ? row('Cash', amount(sale.cashGiven)) + row('Change', amount(sale.change))
    : '';
  let payment;
  if (paid) {
    payment = cashRows || row(paymentLabel(sale.paymentMethod), amount(sale.amountPaid));
  } else {
    payment = (sale.amountPaid > 0 ? row(`Paid (${paymentLabel(sale.paymentMethod)})`, amount(sale.amountPaid)) : '') +
      cashRows +
      row('Balance owed', amount(sale.outstanding), 'tr-strong');
  }

  return `
    <div class="tr-head">
      <div class="tr-shop">${escapeHtml(SHOP.name)}</div>
      <div>${escapeHtml(SHOP.address)}</div>
      <div>Tel. ${escapeHtml(SHOP.phone)}</div>
    </div>
    ${divider()}
    <div class="tr-title">${title}</div>
    ${divider()}
    <div class="tr-meta">
      ${row('Receipt No.', number)}
      ${row('Date', `${when.date} &nbsp;${when.time}`)}
      ${sale.customerName ? row('Customer', escapeHtml(sale.customerName)) : ''}
      ${row('Served by', sale.servedBy ? escapeHtml(sale.servedBy) : '–')}
    </div>
    ${divider()}
    <div class="tr-row tr-colhead"><span>Description</span><span>Price</span></div>
    ${lines}
    ${divider()}
    ${sale.discountTotal > 0 ? row('Subtotal', amount(sale.subtotal)) + row('Discount', `-${amount(sale.discountTotal)}`) : ''}
    ${row('Total', `¢${amount(sale.total)}`, 'tr-total')}
    ${payment}
    ${divider()}
    <div class="tr-thanks">THANK YOU FOR SHOPPING WITH US!</div>
    ${barcodeSvg(number)}
    <div class="tr-center tr-small">${number}</div>
  `;
}

document.getElementById('print-btn').addEventListener('click', () => window.print());

// "Back" returns to the page that opened the receipt (Record Sale, Fridge or Documents).
const BACK_PAGES = { sales: '/sales.html', fridge: '/fridge.html', documents: '/documents.html', inventory: '/inventory.html', customer: '/customers.html' };
document.getElementById('back-link').href =
  BACK_PAGES[new URLSearchParams(window.location.search).get('from')] || '/documents.html';

(async function init() {
  const root = document.getElementById('receipt-root');
  const params = new URLSearchParams(window.location.search);
  const saleId = params.get('saleId');

  if (!saleId) {
    root.innerHTML = '<p class="error-text">No sale specified.</p>';
    return;
  }

  try {
    const sale = await api.get(`/api/sales/${encodeURIComponent(saleId)}`);
    root.innerHTML = renderReceipt(sale);
    document.title = `Receipt ${String(sale.id).padStart(6, '0')} | Mamalu Ventures`;
    if (params.has('print')) window.print();
  } catch (err) {
    root.innerHTML = `<p class="error-text">${escapeHtml(err.message)}</p>`;
  }
})();
