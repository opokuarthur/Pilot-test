const FRIDGE_TABS = [
  { key: 'sell', label: 'Fridge Sale', href: '/fridge.html' },
  { key: 'stock', label: 'Fridge Stock', href: '/fridge-stock.html' },
  { key: 'move', label: 'Move to Fridge', href: '/fridge-move.html' },
];

function renderFridgeTabs(activeKey) {
  const mount = document.getElementById('fridge-tabs');
  if (!mount) return;
  mount.innerHTML = FRIDGE_TABS.map(
    (t) => `<a class="tab-link${t.key === activeKey ? ' active' : ''}" href="${t.href}">${t.label}</a>`
  ).join('');
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// 12 -> "12", 10.5 -> "10.5"
function formatQty(n) {
  return String(round2(Number(n) || 0));
}

function formatWhen(sqlDate) {
  const d = new Date(String(sqlDate).replace(' ', 'T') + 'Z');
  return d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const FRIDGE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14"/><path d="M9 5v2M9 13v4"/></svg>';
