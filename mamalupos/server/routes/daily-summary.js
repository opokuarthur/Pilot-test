const express = require('express');
const { db } = require('../db');

const router = express.Router();

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function computeSummary(date) {
  const revenue = db
    .prepare(`SELECT COALESCE(SUM(total), 0) AS value FROM sales WHERE kind = 'sale' AND date(created_at) = ?`)
    .get(date).value;

  const costOfGoods = db
    .prepare(
      `SELECT COALESCE(SUM(si.quantity * si.cost_price), 0) AS value
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE date(s.created_at) = ?`
    )
    .get(date).value;

  const operatingExpenses = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS value FROM expenses WHERE expense_date = ?`)
    .get(date).value;

  const outstandingCredit = db
    .prepare(
      `SELECT COALESCE(SUM(total - amount_paid), 0) AS value
       FROM sales
       WHERE kind = 'sale' AND date(created_at) = ? AND payment_status != 'paid'`
    )
    .get(date).value;

  const profit = round2(revenue - costOfGoods - operatingExpenses);

  return {
    date,
    revenue: round2(revenue),
    costOfGoods: round2(costOfGoods),
    operatingExpenses: round2(operatingExpenses),
    outstandingCredit: round2(outstandingCredit),
    profit,
  };
}

function computeChannelSplit(date) {
  const rows = db
    .prepare(
      `SELECT s.channel AS channel,
              COALESCE(SUM(si.line_total), 0) AS revenue,
              COALESCE(SUM(si.quantity * si.cost_price), 0) AS cost
       FROM sales s JOIN sale_items si ON si.sale_id = s.id
       WHERE date(s.created_at) = ?
       GROUP BY s.channel`
    )
    .all(date);
  const split = {};
  for (const channel of ['shop', 'fridge']) {
    const row = rows.find((r) => r.channel === channel) || { revenue: 0, cost: 0 };
    split[channel] = {
      revenue: round2(row.revenue),
      costOfGoods: round2(row.cost),
      grossProfit: round2(row.revenue - row.cost),
    };
  }
  return split;
}

router.get('/', (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : todayIso();

  const closure = db.prepare('SELECT * FROM day_closures WHERE closure_date = ?').get(date);
  if (closure) {
    return res.json({
      date,
      closed: true,
      closedAt: closure.closed_at,
      revenue: closure.revenue,
      costOfGoods: closure.cost_of_goods,
      operatingExpenses: closure.operating_expenses,
      outstandingCredit: closure.outstanding_credit,
      profit: closure.profit,
      byChannel: computeChannelSplit(date),
    });
  }

  res.json({ ...computeSummary(date), byChannel: computeChannelSplit(date), closed: false, closedAt: null });
});

router.post('/close', (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.date) ? req.body.date : todayIso();

  const existing = db.prepare('SELECT * FROM day_closures WHERE closure_date = ?').get(date);
  if (existing) {
    return res.status(400).json({ errors: [`${date} has already been closed.`] });
  }

  const summary = computeSummary(date);
  db.prepare(
    `INSERT INTO day_closures (closure_date, revenue, cost_of_goods, operating_expenses, outstanding_credit, profit)
     VALUES (@date, @revenue, @costOfGoods, @operatingExpenses, @outstandingCredit, @profit)`
  ).run(summary);

  const closure = db.prepare('SELECT * FROM day_closures WHERE closure_date = ?').get(date);
  res.status(201).json({
    date,
    closed: true,
    closedAt: closure.closed_at,
    revenue: closure.revenue,
    costOfGoods: closure.cost_of_goods,
    operatingExpenses: closure.operating_expenses,
    outstandingCredit: closure.outstanding_credit,
    profit: closure.profit,
  });
});

module.exports = router;
