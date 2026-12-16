const express = require('express');
const { db } = require('../db');

const router = express.Router();

router.get('/', (req, res) => {
  const todaySales = db
    .prepare(`SELECT COALESCE(SUM(total), 0) AS value FROM sales WHERE kind = 'sale' AND date(created_at) = date('now')`)
    .get().value;

  const goodsTradedMonth = db
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS value FROM sales
       WHERE kind = 'sale' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`
    )
    .get().value;

  const transactionsToday = db
    .prepare(`SELECT COUNT(*) AS value FROM sales WHERE kind = 'sale' AND date(created_at) = date('now')`)
    .get().value;

  const lowStockCount = db
    .prepare(`SELECT COUNT(*) AS value FROM products WHERE location = 'shop' AND quantity > 0 AND quantity <= 5`)
    .get().value;

  const outOfStockCount = db
    .prepare(`SELECT COUNT(*) AS value FROM products WHERE location = 'shop' AND quantity <= 0`)
    .get().value;

  const recentSales = db
    .prepare(
      `SELECT s.id, s.created_at, s.total, s.payment_status, s.customer_name, s.channel,
              GROUP_CONCAT(si.product_name || ' x' || si.quantity, ', ') AS items_summary
       FROM sales s
       LEFT JOIN sale_items si ON si.sale_id = s.id
       WHERE s.kind = 'sale'
       GROUP BY s.id
       ORDER BY s.created_at DESC
       LIMIT 5`
    )
    .all()
    .map((row) => ({
      id: row.id,
      createdAt: row.created_at,
      total: row.total,
      paymentStatus: row.payment_status,
      customerName: row.customer_name,
      channel: row.channel,
      itemsSummary: row.items_summary || '',
    }));

  const response = { todaySales, goodsTradedMonth, transactionsToday, lowStockCount, outOfStockCount, recentSales };

  if (req.user.role === 'owner') {
    const stockValue = db
      .prepare(`SELECT COALESCE(SUM(quantity * cost_price), 0) AS value FROM products`)
      .get().value;

    const cogsMonth = db
      .prepare(
        `SELECT COALESCE(SUM(si.quantity * si.cost_price), 0) AS value
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
         WHERE strftime('%Y-%m', s.created_at) = strftime('%Y-%m', 'now')`
      )
      .get().value;

    const failedLogins = db
      .prepare(
        `SELECT COUNT(*) AS value FROM activity_log
         WHERE action IN ('login_failed', 'recovery_failed') AND created_at >= datetime('now', '-1 day')`
      )
      .get().value;
    const lockedAccounts = db
      .prepare('SELECT name, locked_until FROM users WHERE locked_until IS NOT NULL')
      .all()
      .filter((u) => new Date(u.locked_until) > new Date())
      .map((u) => u.name);
    response.security = { failedLogins24h: failedLogins, lockedAccounts };

    response.stockValue = stockValue;
    response.monthlyProfit = goodsTradedMonth - cogsMonth;
  }

  res.json(response);
});

module.exports = router;
