const SALES_TABS = [
  { key: 'record', label: 'Record Sale', href: '/sales.html' },
  { key: 'history', label: 'History', href: '/sales-history.html' },
  { key: 'credit', label: 'Credit & Partial', href: '/sales-credit.html' },
  { key: 'daily-summary', label: 'Daily Summary', href: '/sales-daily-summary.html', ownerOnly: true },
];

async function renderSalesTabs(activeKey) {
  const mount = document.getElementById('sales-tabs');
  if (!mount) return;
  const user = await getCurrentUser();
  const isOwner = !!user && user.role === 'owner';

  mount.innerHTML = SALES_TABS.filter((t) => !t.ownerOnly || isOwner)
    .map((t) => `<a class="tab-link${t.key === activeKey ? ' active' : ''}" href="${t.href}">${t.label}</a>`)
    .join('');
}
