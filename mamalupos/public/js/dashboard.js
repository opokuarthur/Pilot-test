function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const REFRESH_EVERY_MS = 30 * 1000;

async function loadDashboard({ background = false } = {}) {
  try {
    const stats = background ? await api.getBackground('/api/dashboard') : await api.get('/api/dashboard');
    document.getElementById('refreshed-at').textContent =
      `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.`;

    const security = stats.security;
    const securityCard = document.getElementById('security-alert-card');
    if (security && (security.failedLogins24h > 0 || security.lockedAccounts.length > 0)) {
      securityCard.hidden = false;
      const failedTag = document.getElementById('failed-logins-tag');
      failedTag.hidden = security.failedLogins24h === 0;
      failedTag.textContent = `${security.failedLogins24h} wrong PIN/password ${security.failedLogins24h === 1 ? 'try' : 'tries'} in the last 24 hours`;
      const lockedTag = document.getElementById('locked-accounts-tag');
      lockedTag.hidden = security.lockedAccounts.length === 0;
      lockedTag.textContent = `Locked right now: ${security.lockedAccounts.join(', ')}`;
    } else {
      securityCard.hidden = true;
    }
    document.getElementById('stat-today-sales').textContent = formatMoney(stats.todaySales);
    document.getElementById('stat-transactions-today').textContent =
      `${stats.transactionsToday} transaction${stats.transactionsToday === 1 ? '' : 's'} today`;
    document.getElementById('stat-goods-traded').textContent = formatMoney(stats.goodsTradedMonth);

    if (stats.stockValue !== undefined) {
      document.getElementById('stock-value-card').hidden = false;
      document.getElementById('stat-stock-value').textContent = formatMoney(stats.stockValue);
    }
    if (stats.monthlyProfit !== undefined) {
      document.getElementById('monthly-profit-card').hidden = false;
      document.getElementById('stat-monthly-profit').textContent = formatMoney(stats.monthlyProfit);
    }

    document.getElementById('stock-alert-card').hidden = !(stats.lowStockCount > 0 || stats.outOfStockCount > 0);
    const lowTag = document.getElementById('low-stock-tag');
    lowTag.hidden = !(stats.lowStockCount > 0);
    lowTag.textContent = `${stats.lowStockCount} product${stats.lowStockCount === 1 ? '' : 's'} low on stock`;
    const outTag = document.getElementById('out-of-stock-tag');
    outTag.hidden = !(stats.outOfStockCount > 0);
    outTag.textContent = `${stats.outOfStockCount} product${stats.outOfStockCount === 1 ? '' : 's'} out of stock`;

    const rowsEl = document.getElementById('recent-sales-rows');
    const emptyEl = document.getElementById('recent-sales-empty');
    emptyEl.hidden = stats.recentSales.length > 0;
    if (stats.recentSales.length === 0) {
      emptyEl.innerHTML = renderEmptyState({ title: 'No sales yet', message: 'Record your first sale to see it here.' });
    }

    rowsEl.innerHTML = stats.recentSales
      .map(
        (s) => `
          <tr>
            <td>${escapeHtml(s.createdAt)}</td>
            <td>${s.channel === 'fridge' ? '<span class="tag tag-fridge">Fridge</span> ' : ''}${escapeHtml(s.itemsSummary)}</td>
            <td>${s.customerName ? escapeHtml(s.customerName) : '–'}</td>
            <td><span class="tag${s.paymentStatus === 'paid' ? ' tag-success' : ' tag-warning'}">${escapeHtml(s.paymentStatus)}</span></td>
            <td>${formatMoney(s.total)}</td>
          </tr>
        `
      )
      .join('');
  } catch (err) {
    if (!background) showToast(err.message, true);
  }
}

(async function init() {
  document.getElementById('recent-sales-rows').innerHTML = skeletonRows(5, 3);
  await loadDashboard();
  // Refresh in the background so the numbers stay current (e.g. on the owner's phone).
  setInterval(() => {
    if (document.visibilityState === 'visible') loadDashboard({ background: true });
  }, REFRESH_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') loadDashboard({ background: true });
  });
})();
