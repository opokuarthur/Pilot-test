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
