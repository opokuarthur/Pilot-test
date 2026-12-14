const dateInput = document.getElementById('summary-date');
const refreshBtn = document.getElementById('refresh-btn');
const closeDayBtn = document.getElementById('close-day-btn');
const closedNote = document.getElementById('closed-note');

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadSummary() {
  const date = dateInput.value || todayIso();
  const summary = await api.get(`/api/daily-summary?date=${encodeURIComponent(date)}`);

  document.getElementById('stat-revenue').textContent = formatMoney(summary.revenue);
  document.getElementById('stat-cogs').textContent = formatMoney(summary.costOfGoods);
  document.getElementById('stat-expenses').textContent = formatMoney(summary.operatingExpenses);
  document.getElementById('stat-profit').textContent = formatMoney(summary.profit);
  document.getElementById('stat-outstanding-credit').textContent = formatMoney(summary.outstandingCredit);

  const shop = summary.byChannel ? summary.byChannel.shop : { revenue: summary.revenue, grossProfit: 0 };
  const fridge = summary.byChannel ? summary.byChannel.fridge : { revenue: 0, grossProfit: 0 };
  const both = shop.revenue + fridge.revenue;
  document.getElementById('split-shop').style.width = both ? `${(shop.revenue / both) * 100}%` : '0';
  document.getElementById('split-fridge').style.width = both ? `${(fridge.revenue / both) * 100}%` : '0';
  document.getElementById('split-shop-text').textContent =
    `Shop: ${formatMoney(shop.revenue)} · profit ${formatMoney(shop.grossProfit)}`;
  document.getElementById('split-fridge-text').textContent =
    `Fridge: ${formatMoney(fridge.revenue)} · profit ${formatMoney(fridge.grossProfit)}`;

  if (summary.closed) {
    closedNote.hidden = false;
    closedNote.textContent = `This day was closed on ${new Date(summary.closedAt.replace(' ', 'T') + 'Z').toLocaleString()}. Figures shown are frozen from close-out.`;
    closeDayBtn.disabled = true;
    closeDayBtn.textContent = 'Day Closed';
  } else {
    closedNote.hidden = true;
    closeDayBtn.disabled = false;
    closeDayBtn.textContent = 'Close for the Day';
  }
}

refreshBtn.addEventListener('click', () => loadSummary().catch((err) => showToast(err.message, true)));
dateInput.addEventListener('change', () => loadSummary().catch((err) => showToast(err.message, true)));

closeDayBtn.addEventListener('click', async () => {
  const date = dateInput.value || todayIso();
  const ok = await confirmDialog({
    title: 'Close for the day',
    message: `Close out ${date}? This freezes today's figures for the record and cannot be undone.`,
    confirmLabel: 'Close Day',
  });
  if (!ok) return;

  try {
    await api.post('/api/daily-summary/close', { date });
    showToast('Day closed.');
    await loadSummary();
  } catch (err) {
    showToast(err.message, true);
  }
});

(async function init() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'owner') {
    document.getElementById('denied-card').hidden = false;
    return;
  }
  document.getElementById('owner-only-content').hidden = false;

  dateInput.value = todayIso();
  try {
    await loadSummary();
  } catch (err) {
    showToast(err.message, true);
  }
})();
