const express = require('express');
const { db } = require('../db');
const { requireOwner } = require('../lib/auth');
const { logActivity } = require('../lib/activity');
const { buildXlsx } = require('../lib/xlsx');

const router = express.Router();

function toProduct(row, { includeCost }) {
  const product = {
    id: row.id,
    name: row.name,
    unit: row.unit,
    sellingPrice: row.selling_price,
    quantity: row.quantity,
    category: row.category,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeCost) product.costPrice = row.cost_price;
  return product;
}

function validateProductInput(body, { partial = false } = {}) {
  const errors = [];
  const out = {};

  if (!partial || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      errors.push('Product name is required.');
    } else {
      out.name = body.name.trim();
    }
  }

  if (body.unit !== undefined) {
    out.unit = body.unit === null ? null : String(body.unit).trim() || null;
  }

  if (body.category !== undefined) {
    out.category = body.category === null ? null : String(body.category).trim() || null;
  }

  for (const field of ['costPrice', 'sellingPrice', 'quantity']) {
    if (!partial || body[field] !== undefined) {
      const num = Number(body[field]);
      if (Number.isNaN(num) || num < 0) {
        errors.push(`${field} must be a non-negative number.`);
      } else {
        out[field] = num;
      }
    }
  }

  return { errors, values: out };
}

router.get('/categories', (req, res) => {
  const rows = db
    .prepare(
      `SELECT DISTINCT category FROM products
       WHERE location = 'shop' AND category IS NOT NULL AND TRIM(category) != ''
       ORDER BY category COLLATE NOCASE`
    )
    .all();
  res.json(rows.map((r) => r.category));
});

router.get('/', (req, res) => {
  const q = (req.query.q || '').trim();
  let rows;
  if (q) {
    rows = db
      .prepare(
        `SELECT * FROM products
         WHERE location = 'shop' AND (name LIKE ? OR category LIKE ?)
         ORDER BY name COLLATE NOCASE`
      )
      .all(`%${q}%`, `%${q}%`);
  } else {
    rows = db.prepare("SELECT * FROM products WHERE location = 'shop' ORDER BY name COLLATE NOCASE").all();
  }
  res.json(rows.map((r) => toProduct(r, { includeCost: true })));
});

function getShopProduct(id) {
  return db.prepare("SELECT * FROM products WHERE id = ? AND location = 'shop'").get(id);
}

// ---- Stock report ------------------------------------------------------------
// For each shop product over a period: stock at the start, stock in (new product + deliveries),
// sold, moved to the fridge, corrections (quantity edits), and stock at the end.
// Worked out backwards from today's quantity using the sales, activity log and fridge moves.
function round2s(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function reportRange(query) {
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const from = isDate(query.from) ? query.from : null;
  const to = isDate(query.to) ? query.to : null;
  return { from, to, error: from && to && from > to ? 'The start date is after the end date.' : null };
}

function computeStockReport(from, to) {
  const products = db.prepare("SELECT * FROM products WHERE location = 'shop' ORDER BY name COLLATE NOCASE").all();
  const byId = new Map(products.map((p) => [p.id, p]));
  const byName = new Map(products.map((p) => [p.name.toLowerCase(), p]));
  const rows = new Map(
    products.map((p) => [p.id, { opening: 0, stockIn: 0, sold: 0, toFridge: 0, corrections: 0, after: 0, soldValue: 0, soldCost: 0 }])
  );

  // every change: { id, day: 'YYYY-MM-DD', field, delta, value?, cost? }
  const events = [];
  for (const r of db
    .prepare(
      `SELECT i.product_id AS id, date(s.created_at) AS day, i.quantity, i.line_total, i.quantity * i.cost_price AS cost
       FROM sale_items i JOIN sales s ON s.id = i.sale_id
       WHERE i.product_id IS NOT NULL`
    )
    .all()) {
    if (byId.has(r.id)) events.push({ id: r.id, day: r.day, field: 'sold', delta: -r.quantity, value: r.line_total, cost: r.cost });
  }
  for (const r of db
    .prepare(
      `SELECT action, details, date(created_at) AS day FROM activity_log
       WHERE action IN ('stock_received', 'product_edited', 'product_created')`
    )
    .all()) {
    let d;
    try {
      d = JSON.parse(r.details || '{}');
    } catch {
      continue;
    }
    let product = d.productId != null ? byId.get(Number(d.productId)) : null;
    if (!product && r.action === 'product_created' && d.productId == null && d.productName) {
      product = byName.get(String(d.productName).toLowerCase());
    }
    if (!product) continue;
    if (r.action === 'stock_received' && Number(d.quantityAdded)) {
      events.push({ id: product.id, day: r.day, field: 'stockIn', delta: Number(d.quantityAdded) });
    } else if (r.action === 'product_created' && Number(d.quantity)) {
      events.push({ id: product.id, day: r.day, field: 'stockIn', delta: Number(d.quantity) });
    } else if (r.action === 'product_edited' && d.changes && d.changes.quantity) {
      const delta = Number(d.changes.quantity.to) - Number(d.changes.quantity.from);
      if (delta) events.push({ id: product.id, day: r.day, field: 'corrections', delta });
    }
  }
  for (const r of db
    .prepare(`SELECT source_product_id AS id, packs, date(created_at) AS day FROM fridge_movements WHERE kind = 'move'`)
    .all()) {
    if (byId.has(r.id) && r.packs) events.push({ id: r.id, day: r.day, field: 'toFridge', delta: -r.packs });
  }

  // Older versions of the app did not record a new product's starting quantity (or what an edit
  // changed). Whatever the records can't explain is counted as stock in on the day the product was added,
  // so every product starts from 0 and the numbers always add up to what is on the shelf now.
  const explained = new Map();
  for (const e of events) explained.set(e.id, (explained.get(e.id) || 0) + e.delta);
  for (const p of products) {
    const gap = round2s(p.quantity - (explained.get(p.id) || 0));
    if (Math.abs(gap) > 0.001) {
      events.push({ id: p.id, day: String(p.created_at).slice(0, 10), field: gap > 0 ? 'stockIn' : 'corrections', delta: gap });
    }
  }

  for (const e of events) {
    const row = rows.get(e.id);
    if (to && e.day > to) {
      row.after += e.delta; // happened after the period: undo it to get the closing stock
    } else if (!from || e.day >= from) {
      row[e.field] += Math.abs(e.delta) * (e.field === 'corrections' ? Math.sign(e.delta) : 1);
      if (e.field === 'sold') {
        row.soldValue += e.value;
        row.soldCost += e.cost;
      }
    }
  }

  // average sold per day over the last 30 days, for "days left"
  const recent = new Map(
    db
      .prepare(
        `SELECT i.product_id AS id, SUM(i.quantity) AS qty
         FROM sale_items i JOIN sales s ON s.id = i.sale_id
         WHERE s.created_at >= datetime('now', '-30 days') AND i.product_id IS NOT NULL
         GROUP BY i.product_id`
      )
      .all()
      .map((r) => [r.id, r.qty])
  );
  const firstSale = db.prepare('SELECT MIN(created_at) AS first FROM sales').get().first;
  const daysTrading = firstSale
    ? Math.min(30, Math.max(1, Math.ceil((Date.now() - new Date(firstSale.replace(' ', 'T') + 'Z').getTime()) / 86400000)))
    : 30;

  const items = products.map((p) => {
    const r = rows.get(p.id);
    const closing = round2s(p.quantity - r.after);
    const opening = round2s(closing - r.stockIn + r.sold + r.toFridge - r.corrections);
    const perDay = (recent.get(p.id) || 0) / daysTrading;
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      unit: p.unit,
      costPrice: p.cost_price,
      sellingPrice: p.selling_price,
      opening,
      stockIn: round2s(r.stockIn),
      sold: round2s(r.sold),
      toFridge: round2s(r.toFridge),
      corrections: round2s(r.corrections),
      closing,
      closingCostValue: round2s(closing * p.cost_price),
      closingSellValue: round2s(closing * p.selling_price),
      soldValue: round2s(r.soldValue),
      soldCost: round2s(r.soldCost),
      quantityNow: p.quantity,
      soldPerDay: Math.round(perDay * 100) / 100,
      daysLeft: perDay > 0 ? Math.floor(p.quantity / perDay) : null,
    };
  });

  const sum = (key) => round2s(items.reduce((t, i) => t + i[key], 0));
  const fridge = db
    .prepare("SELECT id, name, quantity, cost_price, selling_price FROM products WHERE location = 'fridge' ORDER BY name COLLATE NOCASE")
    .all()
    .map((f) => ({
      id: f.id,
      name: f.name,
      quantity: f.quantity,
      costValue: round2s(f.quantity * f.cost_price),
      sellValue: round2s(f.quantity * f.selling_price),
    }));

  return {
    from,
    to,
    generatedAt: new Date().toISOString(),
    lowStockThreshold: 5,
    totals: {
      products: items.length,
      closingCostValue: sum('closingCostValue'),
      closingSellValue: sum('closingSellValue'),
      soldValue: sum('soldValue'),
      soldCost: sum('soldCost'),
      lowStock: items.filter((i) => i.quantityNow > 0 && i.quantityNow <= 5).length,
      outOfStock: items.filter((i) => i.quantityNow <= 0).length,
      fridgeCostValue: round2s(fridge.reduce((t, f) => t + f.costValue, 0)),
      fridgeSellValue: round2s(fridge.reduce((t, f) => t + f.sellValue, 0)),
    },
    items,
    fridge,
  };
}

router.get('/report', (req, res) => {
  const { from, to, error } = reportRange(req.query);
  if (error) return res.status(400).json({ error });
  res.json(computeStockReport(from, to));
});

// The same report as an Excel file to save or send.
router.get('/report.xlsx', (req, res) => {
  const { from, to, error } = reportRange(req.query);
  if (error) return res.status(400).json({ error });
  const r = computeStockReport(from, to);
  const nice = (d) => d.split('-').reverse().join('/');
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const period = from && to ? `${nice(from)} to ${nice(to)}` : from ? `${nice(from)} to ${nice(todayIso)}` : to ? `Up to ${nice(to)}` : 'All time';
  const made = `Made ${nice(todayIso)} ${String(today.getHours()).padStart(2, '0')}:${String(today.getMinutes()).padStart(2, '0')} by ${req.user ? req.user.name : ''}`;
  const title = [['MAMALU VENTURES'], ['Stock Report', period], [made]];
  const t = r.totals;
  const sum = (key) => round2s(r.items.reduce((s, i) => s + i[key], 0));

  const summary = {
    name: 'Summary',
    titleRows: title,
    columns: [{ header: 'Item', width: 38 }, { header: 'Amount', width: 18, type: 'money' }],
    rows: [
      ['Stock value at cost (end of period)', t.closingCostValue],
      ['Stock value at selling price (end of period)', t.closingSellValue],
      ['Profit if all of it is sold', round2s(t.closingSellValue - t.closingCostValue)],
      ['Shop sales in the period', t.soldValue],
      ['Cost of what was sold', t.soldCost],
      ['Profit on what was sold', round2s(t.soldValue - t.soldCost)],
      ['Fridge stock value at cost (now)', t.fridgeCostValue],
      ['Fridge stock value at selling price (now)', t.fridgeSellValue],
    ],
    notes: [
      `Products: ${t.products} · Out of stock now: ${t.outOfStock} · Running low (5 or less): ${t.lowStock}`,
      'Shop sales here are from the products in this report (fridge sales are counted in the Financial Statement).',
    ],
  };

  const stock = {
    name: 'Stock movement',
    titleRows: title,
    columns: [
      { header: 'Product', width: 30 },
      { header: 'Category', width: 14 },
      { header: 'Unit', width: 9 },
      { header: 'Start', width: 9, type: 'number' },
      { header: 'In', width: 9, type: 'number' },
      { header: 'Sold', width: 9, type: 'number' },
      { header: 'To fridge', width: 9, type: 'number' },
      { header: 'Corrections', width: 11, type: 'number' },
      { header: 'End', width: 9, type: 'number' },
      { header: 'Cost price', width: 11, type: 'money' },
      { header: 'Selling price', width: 11, type: 'money' },
      { header: 'Value at cost', width: 14, type: 'money' },
      { header: 'Value at selling', width: 14, type: 'money' },
      { header: 'Sales money', width: 13, type: 'money' },
    ],
    rows: r.items.map((i) => [
      i.name, i.category || '', i.unit || '', i.opening, i.stockIn, i.sold, i.toFridge, i.corrections, i.closing,
      i.costPrice, i.sellingPrice, i.closingCostValue, i.closingSellValue, i.soldValue,
    ]),
    totals: ['Total', '', '', sum('opening'), sum('stockIn'), sum('sold'), sum('toFridge'), sum('corrections'), sum('closing'),
      '', '', t.closingCostValue, t.closingSellValue, t.soldValue],
    notes: [
      'Start = stock at the start of the period · In = new products and deliveries · Sold = sold in the shop · ' +
        'To fridge = packs moved to the fridge · Corrections = counts fixed by editing the quantity · End = stock at the end.',
    ],
  };

  const low = r.items
    .filter((i) => i.quantityNow <= r.lowStockThreshold)
    .sort((a, b) => a.quantityNow - b.quantityNow || a.name.localeCompare(b.name));
  const lowSheet = {
    name: 'Running low',
    titleRows: [['MAMALU VENTURES'], ['Running low', `5 or fewer left on ${nice(todayIso)}`]],
    columns: [
      { header: 'Product', width: 30 },
      { header: 'Category', width: 14 },
      { header: 'Left now', width: 10, type: 'number' },
      { header: 'Unit', width: 9 },
      { header: 'Sold per day (last 30 days)', width: 14, type: 'number' },
      { header: 'Days left (about)', width: 12 },
      { header: 'Cost price', width: 11, type: 'money' },
    ],
    rows: low.map((i) => [
      i.name, i.category || '', i.quantityNow, i.unit || '', i.soldPerDay || 0,
      i.quantityNow <= 0 ? 'Out now' : i.daysLeft == null ? 'Not selling' : i.daysLeft,
      i.costPrice,
    ]),
  };

  const fridgeSheet = {
    name: 'Fridge',
    titleRows: [['MAMALU VENTURES'], ['Fridge stock', `on ${nice(todayIso)}`]],
    columns: [
      { header: 'Item', width: 30 },
      { header: 'In fridge', width: 10, type: 'number' },
      { header: 'Value at cost', width: 14, type: 'money' },
      { header: 'Value at selling', width: 14, type: 'money' },
    ],
    rows: r.fridge.map((f) => [f.name, f.quantity, f.costValue, f.sellValue]),
    totals: r.fridge.length
      ? ['Total', round2s(r.fridge.reduce((s, f) => s + f.quantity, 0)), t.fridgeCostValue, t.fridgeSellValue]
      : null,
  };

  const file = buildXlsx([summary, stock, lowSheet, fridgeSheet]);
  const name = `Mamalu stock report ${from || 'start'} to ${to || todayIso}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(file);
});

// Everything that happened to one product: its sales, plus stock coming in and going out.
router.get('/:id/history', (req, res) => {
  const product = getShopProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found.' });

  const days = Number(req.query.days);
  const since = days > 0 ? `-${Math.floor(days)} days` : null;
  const sinceClause = since ? "AND s.created_at >= datetime('now', ?)" : '';
  const sinceArgs = since ? [since] : [];

  const sales = db
    .prepare(
      `SELECT s.id AS sale_id, s.created_at, s.channel, s.payment_status, s.payment_method, s.customer_name, s.user_name,
              i.quantity, i.unit_price, i.discount, i.line_total
       FROM sale_items i JOIN sales s ON s.id = i.sale_id
       WHERE i.product_id = ? ${sinceClause}
       ORDER BY s.created_at DESC, s.id DESC`
    )
    .all(product.id, ...sinceArgs)
    .map((r) => ({
      saleId: r.sale_id,
      createdAt: r.created_at,
      channel: r.channel,
      paymentStatus: r.payment_status,
      paymentMethod: r.payment_method,
      customerName: r.customer_name,
      servedBy: r.user_name,
      quantity: r.quantity,
      unitPrice: r.unit_price,
      discount: r.discount,
      lineTotal: r.line_total,
    }));

  const summary = {
    quantitySold: Math.round(sales.reduce((sum, r) => sum + r.quantity, 0) * 100) / 100,
    salesCount: new Set(sales.map((r) => r.saleId)).size,
    moneyTaken: Math.round(sales.reduce((sum, r) => sum + r.lineTotal, 0) * 100) / 100,
    onCredit: Math.round(sales.filter((r) => r.paymentStatus !== 'paid').reduce((sum, r) => sum + r.lineTotal, 0) * 100) / 100,
    lastSoldAt: sales.length ? sales[0].createdAt : null,
  };

  // Stock changes: deliveries, quantity edits, and packs moved into the fridge.
  const logSince = since ? "AND created_at >= datetime('now', ?)" : '';
  const stock = [];
  const logs = db
    .prepare(
      `SELECT action, details, user_name, created_at FROM activity_log
       WHERE action IN ('stock_received', 'product_edited', 'product_created')
         AND (json_extract(details, '$.productId') = ?
              OR (action = 'product_created' AND json_extract(details, '$.productId') IS NULL
                  AND json_extract(details, '$.productName') = ?))
         ${logSince}
       ORDER BY created_at DESC, id DESC`
    )
    .all(product.id, product.name, ...sinceArgs);
  for (const log of logs) {
    let d = {};
    try {
      d = JSON.parse(log.details || '{}');
    } catch {
      /* ignore a damaged entry */
    }
    if (log.action === 'stock_received') {
      stock.push({ createdAt: log.created_at, kind: 'received', change: d.quantityAdded, by: log.user_name });
    } else if (log.action === 'product_created') {
      stock.push({ createdAt: log.created_at, kind: 'created', change: d.quantity, by: log.user_name });
    } else if (d.changes && d.changes.quantity) {
      const { from, to } = d.changes.quantity;
      stock.push({
        createdAt: log.created_at,
        kind: 'edited',
        from,
        to,
        change: Math.round((Number(to) - Number(from)) * 100) / 100,
        by: log.user_name,
      });
    }
  }
  const moves = db
    .prepare(
      `SELECT fridge_product_name, packs, created_at, user_name FROM fridge_movements
       WHERE source_product_id = ? AND kind = 'move' ${logSince}
       ORDER BY created_at DESC, id DESC`
    )
    .all(product.id, ...sinceArgs);
  for (const m of moves) {
    stock.push({ createdAt: m.created_at, kind: 'fridge', change: -m.packs, fridgeItem: m.fridge_product_name, by: m.user_name });
  }
  stock.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

  res.json({ product: toProduct(product, { includeCost: true }), summary, sales, stock });
});

router.get('/:id', (req, res) => {
  const row = getShopProduct(req.params.id);
  if (!row) return res.status(404).json({ error: 'Product not found.' });
  res.json(toProduct(row, { includeCost: true }));
});

router.post('/', (req, res) => {
  const { errors, values } = validateProductInput(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      `INSERT INTO products (name, unit, cost_price, selling_price, quantity, category)
       VALUES (@name, @unit, @costPrice, @sellingPrice, @quantity, @category)`
    )
    .run({
      name: values.name,
      unit: values.unit ?? null,
      costPrice: values.costPrice,
      sellingPrice: values.sellingPrice,
      quantity: values.quantity,
      category: values.category ?? null,
    });

  logActivity(req.user, 'product_created', {
    productId: Number(result.lastInsertRowid),
    productName: values.name,
    costPrice: values.costPrice,
    sellingPrice: values.sellingPrice,
    quantity: values.quantity,
  });

  const row = getShopProduct(result.lastInsertRowid);
  res.status(201).json(toProduct(row, { includeCost: true }));
});

router.put('/:id', (req, res) => {
  const existing = getShopProduct(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const { errors, values } = validateProductInput(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ errors });

  const merged = {
    name: values.name ?? existing.name,
    unit: values.unit !== undefined ? values.unit : existing.unit,
    costPrice: values.costPrice ?? existing.cost_price,
    sellingPrice: values.sellingPrice ?? existing.selling_price,
    quantity: values.quantity ?? existing.quantity,
    category: values.category !== undefined ? values.category : existing.category,
  };

  db.prepare(
    `UPDATE products
     SET name = @name, unit = @unit, cost_price = @costPrice, selling_price = @sellingPrice,
         quantity = @quantity, category = @category, updated_at = datetime('now')
     WHERE id = @id`
  ).run({ ...merged, id: req.params.id });

  const changes = {};
  const before = {
    name: existing.name,
    unit: existing.unit,
    costPrice: existing.cost_price,
    sellingPrice: existing.selling_price,
    quantity: existing.quantity,
    category: existing.category,
  };
  for (const field of Object.keys(before)) {
    if (before[field] !== merged[field]) changes[field] = { from: before[field], to: merged[field] };
  }
  if (Object.keys(changes).length) {
    logActivity(req.user, 'product_edited', { productName: merged.name, productId: Number(req.params.id), changes });
  }

  const row = getShopProduct(req.params.id);
  res.json(toProduct(row, { includeCost: true }));
});

router.post('/:id/restock', (req, res) => {
  const existing = getShopProduct(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const addedQuantity = Number(req.body.quantity);
  if (!(addedQuantity > 0)) {
    return res.status(400).json({ errors: ['Quantity to add must be greater than zero.'] });
  }

  db.prepare(
    `UPDATE products SET quantity = quantity + @addedQuantity, updated_at = datetime('now') WHERE id = @id`
  ).run({ addedQuantity, id: req.params.id });

  logActivity(req.user, 'stock_received', {
    productName: existing.name,
    productId: existing.id,
    quantityAdded: addedQuantity,
  });

  const row = getShopProduct(req.params.id);
  res.json(toProduct(row, { includeCost: true }));
});

router.delete('/:id', requireOwner, (req, res) => {
  const existing = getShopProduct(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  db.prepare('UPDATE products SET source_product_id = NULL WHERE source_product_id = ?').run(existing.id);
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
  logActivity(req.user, 'product_deleted', { productName: existing.name, productId: existing.id });
  res.status(204).end();
});

module.exports = router;
