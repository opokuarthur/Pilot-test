function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

(async function init() {
  document.getElementById('recent-sales-rows').innerHTML = skeletonRows(5, 3);

  try {
    const stats = await api.get('/api/dashboard');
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

    if (stats.lowStockCount > 0 || stats.outOfStockCount > 0) {
      document.getElementById('stock-alert-card').hidden = false;
      if (stats.lowStockCount > 0) {
        const tag = document.getElementById('low-stock-tag');
        tag.hidden = false;
        tag.textContent = `${stats.lowStockCount} product${stats.lowStockCount === 1 ? '' : 's'} low on stock`;
      }
      if (stats.outOfStockCount > 0) {
        const tag = document.getElementById('out-of-stock-tag');
        tag.hidden = false;
        tag.textContent = `${stats.outOfStockCount} product${stats.outOfStockCount === 1 ? '' : 's'} out of stock`;
      }
    }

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
    showToast(err.message, true);
  }
})();
