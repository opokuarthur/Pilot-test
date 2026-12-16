const express = require('express');
const { db } = require('../db');
const { requireOwner } = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

const PAYMENT_METHODS = ['cash', 'mobile money', 'bank transfer', 'other'];
const PAYMENT_STATUSES = ['paid', 'partial', 'credit'];
const CHANNELS = ['shop', 'fridge'];

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function validateItems(items) {
  const errors = [];
  if (!Array.isArray(items) || items.length === 0) {
    return { errors: ['Cart is empty.'], parsed: [] };
  }

  const parsed = [];
  for (const [index, item] of items.entries()) {
    const label = `Item ${index + 1}`;
    const productId = Number(item.productId);
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    const discount = Number(item.discount) || 0;

    if (!Number.isInteger(productId) || productId <= 0) {
      errors.push(`${label}: no product selected.`);
      continue;
    }
    if (!(quantity > 0)) {
      errors.push(`${label}: quantity must be greater than zero.`);
      continue;
    }
    if (!(unitPrice >= 0)) {
      errors.push(`${label}: unit price must be zero or more.`);
      continue;
    }
    if (discount < 0) {
      errors.push(`${label}: discount cannot be negative.`);
      continue;
    }

    const lineSubtotal = quantity * unitPrice;
    if (discount > lineSubtotal) {
      errors.push(`${label}: discount cannot exceed the line total.`);
      continue;
    }

    parsed.push({ productId, quantity, unitPrice, discount, lineTotal: lineSubtotal - discount });
  }

  return { errors, parsed };
}

function validatePayment(body, total) {
  const paymentStatus = PAYMENT_STATUSES.includes(body.paymentStatus) ? body.paymentStatus : 'paid';
  const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';

  if (paymentStatus === 'paid') {
    return { errors: [], paymentStatus, amountPaid: total, customerName: customerName || null };
  }

  if (!customerName) {
    return { errors: ['Customer name is required for credit or partial sales.'] };
  }

  if (paymentStatus === 'credit') {
    return { errors: [], paymentStatus, amountPaid: 0, customerName };
  }

  // partial
  const amountPaid = Number(body.amountPaid);
  if (!(amountPaid > 0) || amountPaid >= total) {
    return { errors: ['Partial payment amount must be greater than zero and less than the total.'] };
  }
  return { errors: [], paymentStatus, amountPaid, customerName };
}

function toSaleDetail(sale, items) {
  return {
    id: sale.id,
    subtotal: sale.subtotal,
    discountTotal: sale.discount_total,
    total: sale.total,
    paymentMethod: sale.payment_method,
    paymentStatus: sale.payment_status,
    amountPaid: sale.amount_paid,
    outstanding: round2(sale.total - sale.amount_paid),
    customerName: sale.customer_name,
    channel: sale.channel,
    kind: sale.kind,
    note: sale.note,
    servedBy: sale.user_name,
    cashGiven: sale.cash_given,
    change: sale.cash_given == null ? null : round2(sale.cash_given - sale.amount_paid),
    createdAt: sale.created_at,
    items: items.map((i) => ({
      productId: i.product_id,
      productName: i.product_name,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      discount: i.discount,
      lineTotal: i.line_total,
    })),
  };
}

function openingLabel(note) {
  return note ? `Opening balance (${note})` : 'Opening balance';
}

// Sales History and its export list real sales only; opening balances live in Credit and Customers.
function buildSalesFilter(query) {
  const clauses = ["s.kind = 'sale'"];
  const having = [];
  const params = {};

  if (query.from) {
    clauses.push('date(s.created_at) >= @from');
    params.from = query.from;
  }
  if (query.to) {
    clauses.push('date(s.created_at) <= @to');
    params.to = query.to;
  }
  if (query.status && PAYMENT_STATUSES.includes(query.status)) {
    clauses.push('s.payment_status = @status');
    params.status = query.status;
  }
  if (query.channel && CHANNELS.includes(query.channel)) {
    clauses.push('s.channel = @channel');
    params.channel = query.channel;
  }
  if (query.q && String(query.q).trim()) {
    having.push('(items_summary LIKE @q OR s.payment_method LIKE @q OR COALESCE(s.customer_name, \'\') LIKE @q)');
    params.q = `%${String(query.q).trim()}%`;
  }

  return {
    whereSql: `WHERE ${clauses.join(' AND ')}`,
    havingSql: having.length ? `HAVING ${having.join(' AND ')}` : '',
    params,
  };
}

function fetchSalesList(query) {
  const { whereSql, havingSql, params } = buildSalesFilter(query);
  const rows = db
    .prepare(
      `SELECT s.*, GROUP_CONCAT(si.product_name || ' x' || si.quantity, ', ') AS items_summary
       FROM sales s
       LEFT JOIN sale_items si ON si.sale_id = s.id
       ${whereSql}
       GROUP BY s.id
       ${havingSql}
       ORDER BY s.created_at DESC`
    )
    .all(params);

  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    itemsSummary: row.items_summary || '',
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    customerName: row.customer_name,
    channel: row.channel,
    subtotal: row.subtotal,
    discountTotal: row.discount_total,
    total: row.total,
    amountPaid: row.amount_paid,
    outstanding: round2(row.total - row.amount_paid),
  }));
}

router.get('/', (req, res) => {
  res.json(fetchSalesList(req.query));
});

router.get('/:id(\\d+)', (req, res) => {
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(req.params.id);
  if (!sale) return res.status(404).json({ error: 'Sale not found.' });
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(sale.id);
  res.json(toSaleDetail(sale, items));
});

router.get('/export', (req, res) => {
  const rows = fetchSalesList(req.query);
  const header = [
    'Sale ID', 'Date', 'Where', 'Items', 'Payment Method', 'Payment Status',
    'Customer', 'Subtotal', 'Discount', 'Total', 'Amount Paid', 'Outstanding',
  ];
  const csvEscape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.id, r.createdAt, r.channel, r.itemsSummary, r.paymentMethod, r.paymentStatus,
        r.customerName || '', r.subtotal, r.discountTotal, r.total, r.amountPaid, r.outstanding,
      ].map(csvEscape).join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="sales-history.csv"');
  res.send(lines.join('\n'));
});

router.get('/credit', (req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, GROUP_CONCAT(si.product_name || ' x' || si.quantity, ', ') AS items_summary
       FROM sales s
       LEFT JOIN sale_items si ON si.sale_id = s.id
       WHERE s.payment_status != 'paid'
       GROUP BY s.id
       ORDER BY s.created_at DESC`
    )
    .all();

  const sales = rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    kind: row.kind,
    itemsSummary: row.kind === 'opening_balance' ? openingLabel(row.note) : row.items_summary || '',
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    customerName: row.customer_name,
    total: row.total,
    amountPaid: row.amount_paid,
    outstanding: round2(row.total - row.amount_paid),
  }));

  const totalOutstanding = round2(sales.reduce((sum, s) => sum + s.outstanding, 0));
  const activeCreditSales = sales.filter((s) => s.paymentStatus === 'credit').length;
  const partialPayments = sales.filter((s) => s.paymentStatus === 'partial').length;

  res.json({ totalOutstanding, activeCreditSales, partialPayments, sales });
});

router.post('/:id/collect', (req, res) => {
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(req.params.id);
  if (!sale) return res.status(404).json({ error: 'Sale not found.' });
  if (sale.payment_status === 'paid') {
    return res.status(400).json({ errors: ['This sale is already fully paid.'] });
  }

  const outstanding = round2(sale.total - sale.amount_paid);
  const amount = Number(req.body.amount);
  if (!(amount > 0) || amount > outstanding) {
    return res.status(400).json({ errors: [`Enter an amount between 0 and ${outstanding} (the outstanding balance).`] });
  }

  const newAmountPaid = round2(sale.amount_paid + amount);
  const newStatus = newAmountPaid >= sale.total ? 'paid' : 'partial';

  db.prepare(`UPDATE sales SET amount_paid = @amountPaid, payment_status = @status WHERE id = @id`).run({
    amountPaid: newAmountPaid,
    status: newStatus,
    id: sale.id,
  });

  logActivity(req.user, 'payment_collected', { saleId: sale.id, amount, newStatus });

  const updated = db.prepare('SELECT * FROM sales WHERE id = ?').get(sale.id);
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(sale.id);
  res.json(toSaleDetail(updated, items));
});

router.delete('/:id(\\d+)', requireOwner, (req, res) => {
  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(req.params.id);
  if (!sale) return res.status(404).json({ error: 'Sale not found.' });
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(sale.id);

  db.exec('BEGIN');
  try {
    const restockItem = db.prepare(
      `UPDATE products SET quantity = quantity + @quantity, updated_at = datetime('now') WHERE id = @productId`
    );
    for (const item of items) {
      if (item.product_id) restockItem.run({ quantity: item.quantity, productId: item.product_id });
    }

    db.prepare('DELETE FROM sales WHERE id = ?').run(sale.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Could not delete sale: ' + err.message });
  }

  if (sale.kind === 'opening_balance') {
    logActivity(req.user, 'opening_balance_deleted', {
      saleId: sale.id,
      customerName: sale.customer_name,
      amount: sale.total,
    });
    return res.status(204).end();
  }

  logActivity(req.user, 'sale_deleted', {
    saleId: sale.id,
    total: sale.total,
    customerName: sale.customer_name,
    items: items.map((i) => ({ productName: i.product_name, quantity: i.quantity })),
  });

  res.status(204).end();
});

router.post('/', (req, res) => {
  const paymentMethod = PAYMENT_METHODS.includes(req.body.paymentMethod)
    ? req.body.paymentMethod
    : 'cash';

  const channel = req.body.channel === 'fridge' ? 'fridge' : 'shop';

  const { errors, parsed } = validateItems(req.body.items);
  if (errors.length) return res.status(400).json({ errors });

  const productIds = [...new Set(parsed.map((i) => i.productId))];
  const products = new Map();
  for (const id of productIds) {
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!row) return res.status(400).json({ errors: [`Product ${id} no longer exists.`] });
    if (row.location !== channel) {
      return res.status(400).json({
        errors: [channel === 'fridge'
          ? `"${row.name}" is not a fridge item.`
          : `"${row.name}" is a fridge item. Sell it from the Fridge page.`],
      });
    }
    products.set(id, row);
  }

  const requestedByProduct = new Map();
  for (const item of parsed) {
    requestedByProduct.set(item.productId, (requestedByProduct.get(item.productId) || 0) + item.quantity);
  }
  for (const [productId, requestedQty] of requestedByProduct) {
    const product = products.get(productId);
    if (requestedQty > product.quantity) {
      return res.status(400).json({
        errors: [`Not enough stock for "${product.name}" (have ${product.quantity}, need ${requestedQty}).`],
      });
    }
  }

  const subtotal = parsed.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const discountTotal = parsed.reduce((sum, i) => sum + i.discount, 0);
  const total = subtotal - discountTotal;

  if (channel === 'fridge' && req.body.paymentStatus && req.body.paymentStatus !== 'paid') {
    return res.status(400).json({ errors: ['Fridge sales must be paid in full.'] });
  }
  const payment = validatePayment(req.body, total);
  if (payment.errors.length) return res.status(400).json({ errors: payment.errors });

  // Cash handed over by the customer (optional), so the receipt can show the change.
  let cashGiven = null;
  const rawCash = req.body.cashGiven;
  if (paymentMethod === 'cash' && payment.paymentStatus !== 'credit' && rawCash !== undefined && rawCash !== null && String(rawCash).trim() !== '') {
    cashGiven = round2(Number(rawCash));
    if (!(cashGiven >= 0) || !Number.isFinite(cashGiven)) {
      return res.status(400).json({ errors: ['Cash given must be a number.'] });
    }
    if (cashGiven + 0.0001 < round2(payment.amountPaid)) {
      return res.status(400).json({
        errors: [`Cash given (¢${cashGiven.toFixed(2)}) is less than the ¢${round2(payment.amountPaid).toFixed(2)} being paid.`],
      });
    }
  }

  db.exec('BEGIN');
  try {
    const saleResult = db
      .prepare(
        `INSERT INTO sales (subtotal, discount_total, total, payment_method, payment_status, amount_paid, customer_name, channel, user_id, user_name, cash_given)
         VALUES (@subtotal, @discountTotal, @total, @paymentMethod, @paymentStatus, @amountPaid, @customerName, @channel, @userId, @userName, @cashGiven)`
      )
      .run({
        subtotal,
        discountTotal,
        total,
        paymentMethod,
        paymentStatus: payment.paymentStatus,
        amountPaid: payment.amountPaid,
        customerName: payment.customerName,
        channel,
        userId: req.user.id,
        userName: req.user.name,
        cashGiven,
      });

    const saleId = saleResult.lastInsertRowid;

    const insertItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, cost_price, discount, line_total)
       VALUES (@saleId, @productId, @productName, @quantity, @unitPrice, @costPrice, @discount, @lineTotal)`
    );
    const decrementStock = db.prepare(
      `UPDATE products SET quantity = quantity - @quantity, updated_at = datetime('now') WHERE id = @productId`
    );

    const savedItems = [];
    for (const item of parsed) {
      const product = products.get(item.productId);
      insertItem.run({
        saleId,
        productId: item.productId,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        costPrice: product.cost_price,
        discount: item.discount,
        lineTotal: item.lineTotal,
      });
      decrementStock.run({ quantity: item.quantity, productId: item.productId });
      savedItems.push({ ...item, productName: product.name });
    }

    db.exec('COMMIT');

    logActivity(req.user, 'sale_recorded', {
      saleId,
      channel,
      total,
      paymentStatus: payment.paymentStatus,
      customerName: payment.customerName,
    });

    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    res.status(201).json({
      id: sale.id,
      subtotal: sale.subtotal,
      discountTotal: sale.discount_total,
      total: sale.total,
      paymentMethod: sale.payment_method,
      paymentStatus: sale.payment_status,
      amountPaid: sale.amount_paid,
      outstanding: round2(sale.total - sale.amount_paid),
      customerName: sale.customer_name,
      channel: sale.channel,
      servedBy: sale.user_name,
      cashGiven: sale.cash_given,
      change: sale.cash_given == null ? null : round2(sale.cash_given - sale.amount_paid),
      createdAt: sale.created_at,
      items: savedItems.map((i) => ({
        productId: i.productId,
        productName: i.productName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        discount: i.discount,
        lineTotal: i.lineTotal,
      })),
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Could not record sale: ' + err.message });
  }
});

module.exports = router;
