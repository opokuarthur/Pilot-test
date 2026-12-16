let report = null;

const els = {
  period: document.getElementById('period'),
  from: document.getElementById('from'),
  to: document.getElementById('to'),
  category: document.getElementById('category'),
  show: document.getElementById('show'),
  sort: document.getElementById('sort'),
  search: document.getElementById('search'),
  rows: document.getElementById('report-rows'),
  foot: document.getElementById('report-foot'),
};

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function niceDate(value) {
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

function qty(n) {
  return String(Math.round(Number(n) * 100) / 100);
}

// movement cells: blank-looking dash for nothing, so the numbers that matter stand out
function moveCell(n, sign = '') {
  if (!n) return '<span class="muted">–</span>';
  return `${sign}${qty(Math.abs(n))}`;
}

function periodRange() {
  const now = new Date();
  const today = iso(now);
  switch (els.period.value) {
    case 'today':
      return { from: today, to: today, label: `Today, ${niceDate(today)}` };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { from: iso(y), to: iso(y), label: `Yesterday, ${niceDate(iso(y))}` };
    }
    case 'week': {
      const start = new Date(now);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Monday
      return { from: iso(start), to: today, label: `This week, ${niceDate(iso(start))} to ${niceDate(today)}` };
    }
    case 'lastmonth': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: iso(start), to: iso(end), label: `Last month, ${niceDate(iso(start))} to ${niceDate(iso(end))}` };
    }
    case 'all':
      return { from: null, to: null, label: 'All time' };
    case 'custom': {
      const from = els.from.value || null;
      const to = els.to.value || null;
      const label = from && to ? `${niceDate(from)} to ${niceDate(to)}` : from ? `From ${niceDate(from)}` : to ? `Up to ${niceDate(to)}` : 'All time';
      return { from, to, label };
    }
    default: {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: iso(start), to: today, label: `This month, ${niceDate(iso(start))} to ${niceDate(today)}` };
    }
  }
}

async function load() {
  const range = periodRange();
  const params = new URLSearchParams();
  if (range.from) params.set('from', range.from);
  if (range.to) params.set('to', range.to);
  els.rows.innerHTML = skeletonRows(8, 6);
  try {
    report = await api.get(`/api/inventory/report${params.toString() ? '?' + params : ''}`);
  } catch (err) {
    els.rows.innerHTML = '';
    showToast(err.message, true);
    return;
  }
  report.label = range.label;
  fillCategories();
  render();
}

function fillCategories() {
  const current = els.category.value;
  const cats = [...new Set(report.items.map((i) => i.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  els.category.innerHTML =
    '<option value="">All categories</option>' + cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  if (cats.includes(current)) els.category.value = current;
}

function visibleItems() {
  const words = els.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let items = report.items.filter((i) => {
    if (els.category.value && i.category !== els.category.value) return false;
    if (els.show.value === 'moved' && !(i.stockIn || i.sold || i.toFridge || i.corrections)) return false;
    if (els.show.value === 'low' && !(i.quantityNow > 0 && i.quantityNow <= report.lowStockThreshold)) return false;
    if (els.show.value === 'out' && !(i.quantityNow <= 0)) return false;
    const hay = `${i.name} ${i.category || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const by = {
    name: (a, b) => a.name.localeCompare(b.name),
    sold: (a, b) => b.sold - a.sold || a.name.localeCompare(b.name),
    value: (a, b) => b.closingCostValue - a.closingCostValue || a.name.localeCompare(b.name),
    closing: (a, b) => a.closing - b.closing || a.name.localeCompare(b.name),
  }[els.sort.value];
  items = items.slice().sort(by);
  return items;
}

function render() {
  const t = report.totals;
  document.getElementById('report-subtitle').textContent = report.label;
  document.getElementById('print-period').textContent = report.label;
  document.getElementById('print-footer').textContent = `Printed ${new Date().toLocaleString()}`;

  const items = visibleItems();
  const filtered = items.length !== report.items.length;
  const sum = (key) => items.reduce((s, i) => s + i[key], 0);

  // tiles follow the filter, so "Category: Water" shows the water numbers
  const costValue = sum('closingCostValue');
  const sellValue = sum('closingSellValue');
  const soldValue = sum('soldValue');
  const soldCost = sum('soldCost');
  document.getElementById('t-cost').textContent = formatMoney(costValue);
  document.getElementById('t-cost-hint').textContent = `at the end of the period${filtered ? ' · shown products' : ''}`;
  document.getElementById('t-sell').textContent = formatMoney(sellValue);
  document.getElementById('t-sell-hint').textContent = `${formatMoney(sellValue - costValue)} profit if all sold`;
  document.getElementById('t-sold').textContent = formatMoney(soldValue);
  document.getElementById('t-sold-hint').textContent = soldValue
    ? `${qty(sum('sold'))} items · ${formatMoney(soldValue - soldCost)} profit`
    : 'nothing sold in the shop';
  document.getElementById('t-low').textContent = String(t.lowStock + t.outOfStock);
  document.getElementById('t-low-hint').textContent = `${t.outOfStock} out of stock · ${t.lowStock} running low`;

  document.getElementById('row-count').textContent = filtered
    ? `${items.length} of ${report.items.length} products`
    : `${items.length} products`;

  const emptyEl = document.getElementById('report-empty');
  emptyEl.hidden = items.length > 0;
  if (!items.length) {
    emptyEl.innerHTML = renderEmptyState({ title: 'No products to show', message: 'Try a different filter or search.' });
  }

  els.rows.innerHTML = items
    .map((i) => {
      const unit = i.unit ? ` <span class="muted">${escapeHtml(i.unit)}</span>` : '';
      const endClass = i.closing <= 0 ? 'tag tag-danger' : i.closing <= report.lowStockThreshold ? 'tag tag-warning' : '';
      return `
        <tr>
          <td>${escapeHtml(i.name)}${i.category ? `<div class="muted small">${escapeHtml(i.category)}</div>` : ''}</td>
          <td class="num">${qty(i.opening)}</td>
          <td class="num in">${moveCell(i.stockIn, '+')}</td>
          <td class="num out">${moveCell(i.sold, '−')}</td>
          <td class="num out">${moveCell(i.toFridge, '−')}</td>
          <td class="num">${i.corrections ? (i.corrections > 0 ? '+' : '−') + qty(Math.abs(i.corrections)) : '<span class="muted">–</span>'}</td>
          <td class="num"><b class="${endClass}">${qty(i.closing)}</b>${unit}</td>
          <td class="num">${formatMoney(i.closingCostValue)}</td>
        </tr>`;
    })
    .join('');

  els.foot.innerHTML = items.length
    ? `<tr>
        <td>Total${filtered ? ' (shown)' : ''}</td>
        <td class="num">${qty(sum('opening'))}</td>
        <td class="num">+${qty(sum('stockIn'))}</td>
        <td class="num">−${qty(sum('sold'))}</td>
        <td class="num">−${qty(sum('toFridge'))}</td>
        <td class="num">${qty(sum('corrections'))}</td>
        <td class="num">${qty(sum('closing'))}</td>
        <td class="num">${formatMoney(costValue)}</td>
      </tr>`
    : '';

  renderLow();
  renderFridge();
}

function renderLow() {
  const low = report.items
    .filter((i) => i.quantityNow <= report.lowStockThreshold)
    .sort((a, b) => a.quantityNow - b.quantityNow || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) || a.name.localeCompare(b.name));
  const emptyEl = document.getElementById('low-empty');
  emptyEl.hidden = low.length > 0;
  if (!low.length) emptyEl.innerHTML = renderEmptyState({ title: 'Nothing running low', message: 'Every product has more than 5 left.' });
  document.getElementById('low-rows').innerHTML = low
    .map((i) => {
      const days = i.quantityNow <= 0
        ? '<span class="tag tag-danger">Out now</span>'
        : i.daysLeft == null
          ? '<span class="muted">not selling</span>'
          : i.daysLeft <= 2
            ? `<span class="tag tag-warning">${i.daysLeft === 0 ? 'Less than a day' : `About ${i.daysLeft}`}</span>`
            : `About ${i.daysLeft}`;
      return `
        <tr>
          <td>${escapeHtml(i.name)}</td>
          <td class="num">${qty(i.quantityNow)}${i.unit ? ` <span class="muted">${escapeHtml(i.unit)}</span>` : ''}</td>
          <td class="num">${i.soldPerDay ? qty(i.soldPerDay) : '<span class="muted">–</span>'}</td>
          <td class="num">${days}</td>
        </tr>`;
    })
    .join('');
}

function renderFridge() {
  const f = report.fridge;
  const emptyEl = document.getElementById('fridge-empty');
  emptyEl.hidden = f.length > 0;
  if (!f.length) emptyEl.innerHTML = renderEmptyState({ title: 'No fridge items yet', message: 'Fridge items appear here once added.' });
  document.getElementById('fridge-rows').innerHTML = f
    .map((i) => `
      <tr>
        <td>${escapeHtml(i.name)}</td>
        <td class="num">${qty(i.quantity)}</td>
        <td class="num">${formatMoney(i.costValue)}</td>
        <td class="num">${formatMoney(i.sellValue)}</td>
      </tr>`)
    .join('');
  document.getElementById('fridge-foot').innerHTML = f.length
    ? `<tr><td>Total</td><td class="num">${qty(f.reduce((s, i) => s + i.quantity, 0))}</td>
         <td class="num">${formatMoney(report.totals.fridgeCostValue)}</td><td class="num">${formatMoney(report.totals.fridgeSellValue)}</td></tr>`
    : '';
}

function download() {
  if (!report) return;
  const items = visibleItems();
  const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['Mamalu Ventures - Stock Report'].map(csv).join(','),
    [report.label].map(csv).join(','),
    '',
    ['Product', 'Category', 'Unit', 'Start', 'In', 'Sold', 'To fridge', 'Corrections', 'End', 'Cost price', 'Selling price',
      'Value (cost)', 'Value (selling)', 'Sales money'].map(csv).join(','),
    ...items.map((i) => [i.name, i.category, i.unit, i.opening, i.stockIn, i.sold, i.toFridge, i.corrections, i.closing,
      i.costPrice, i.sellingPrice, i.closingCostValue, i.closingSellValue, i.soldValue].map(csv).join(',')),
  ];
  if (report.fridge.length) {
    lines.push('', ['Fridge item', 'In fridge', 'Value (cost)', 'Value (selling)'].map(csv).join(','));
    for (const f of report.fridge) lines.push([f.name, f.quantity, f.costValue, f.sellValue].map(csv).join(','));
  }
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  const range = periodRange();
  a.href = URL.createObjectURL(blob);
  a.download = `stock-report-${range.from || 'start'}-to-${range.to || iso(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

els.period.addEventListener('change', () => {
  const custom = els.period.value === 'custom';
  document.getElementById('from-field').hidden = !custom;
  document.getElementById('to-field').hidden = !custom;
  if (custom && !els.from.value && !els.to.value) {
    const now = new Date();
    els.from.value = iso(new Date(now.getFullYear(), now.getMonth(), 1));
    els.to.value = iso(now);
  }
  load();
});
els.from.addEventListener('change', load);
els.to.addEventListener('change', load);
for (const el of [els.category, els.show, els.sort]) el.addEventListener('change', () => report && render());
let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => report && render(), 120);
});
document.getElementById('print-btn').addEventListener('click', () => window.print());
document.getElementById('download-btn').addEventListener('click', download);

els.to.max = iso(new Date());
els.from.max = iso(new Date());
load();
