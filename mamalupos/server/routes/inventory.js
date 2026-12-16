const express = require('express');
const { db } = require('../db');
const { requireOwner } = require('../lib/auth');
const { logActivity } = require('../lib/activity');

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
