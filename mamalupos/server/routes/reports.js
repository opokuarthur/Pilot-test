const express = require('express');
const { db } = require('../db');

const router = express.Router();

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function computeFinancials(from, to) {
  const clauses = [];
  const params = {};
  if (from) {
    clauses.push('date(created_at) >= @from');
    params.from = from;
  }
  if (to) {
    clauses.push('date(created_at) <= @to');
    params.to = to;
  }
  const whereSales = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  const revenue = db.prepare(`SELECT COALESCE(SUM(total), 0) AS value FROM sales ${whereSales}`).get(params).value;

  const cogsClauses = [];
  const cogsParams = {};
  if (from) {
    cogsClauses.push('date(s.created_at) >= @from');
    cogsParams.from = from;
  }
  if (to) {
    cogsClauses.push('date(s.created_at) <= @to');
    cogsParams.to = to;
  }
  const whereCogs = cogsClauses.length ? `WHERE ${cogsClauses.join(' AND ')}` : '';
  const costOfGoods = db
    .prepare(
      `SELECT COALESCE(SUM(si.quantity * si.cost_price), 0) AS value
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
       ${whereCogs}`
    )
    .get(cogsParams).value;

  const expClauses = [];
  const expParams = {};
  if (from) {
    expClauses.push('expense_date >= @from');
    expParams.from = from;
  }
  if (to) {
    expClauses.push('expense_date <= @to');
    expParams.to = to;
  }
  const whereExp = expClauses.length ? `WHERE ${expClauses.join(' AND ')}` : '';
  const operatingExpenses = db.prepare(`SELECT COALESCE(SUM(amount), 0) AS value FROM expenses ${whereExp}`).get(expParams).value;

  const profit = round2(revenue - costOfGoods - operatingExpenses);

  return {
    from: from || null,
    to: to || null,
    revenue: round2(revenue),
    costOfGoods: round2(costOfGoods),
    operatingExpenses: round2(operatingExpenses),
    profit,
  };
}

router.get('/financial', (req, res) => {
  res.json(computeFinancials(req.query.from, req.query.to));
});

router.get('/financial/export', (req, res) => {
  const summary = computeFinancials(req.query.from, req.query.to);
  const lines = [
    'Metric,Value',
    `Period Start,${summary.from || 'All time'}`,
    `Period End,${summary.to || 'Present'}`,
    `Revenue,${summary.revenue}`,
    `Cost of Goods,${summary.costOfGoods}`,
    `Operating Expenses,${summary.operatingExpenses}`,
    `Profit,${summary.profit}`,
  ];

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="financial-statement.csv"');
  res.send(lines.join('\n'));
});

module.exports = router;
