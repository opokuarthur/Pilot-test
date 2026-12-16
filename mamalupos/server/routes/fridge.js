const express = require('express');
const { db } = require('../db');
const { requireOwner } = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getFridgeItem(id) {
  return db.prepare("SELECT * FROM products WHERE id = ? AND location = 'fridge'").get(id);
}

function getShopProduct(id) {
  return db.prepare("SELECT * FROM products WHERE id = ? AND location = 'shop'").get(id);
}

function toFridgeItem(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    sellingPrice: row.selling_price,
    costPrice: row.cost_price,
    quantity: row.quantity,
    packSize: row.pack_size,
    sourceProductId: row.source_product_id,
    sourceProductName: row.source_name || null,
    sourceProductQuantity: row.source_quantity ?? null,
    sourceProductCost: row.source_cost ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function fetchFridgeItem(id) {
  const row = db
    .prepare(
      `SELECT f.*, s.name AS source_name, s.quantity AS source_quantity, s.cost_price AS source_cost
       FROM products f
       LEFT JOIN products s ON s.id = f.source_product_id AND s.location = 'shop'
       WHERE f.id = ? AND f.location = 'fridge'`
    )
    .get(id);
  return row ? toFridgeItem(row) : null;
}

function recordMovement(user, item, { kind, change, packs = null, packSize = null, source = null }) {
  const after = db.prepare('SELECT quantity FROM products WHERE id = ?').get(item.id).quantity;
  db.prepare(
    `INSERT INTO fridge_movements
       (fridge_product_id, fridge_product_name, source_product_id, source_product_name,
        kind, packs, pack_size, quantity_change, quantity_after, user_id, user_name)
     VALUES (@fridgeId, @fridgeName, @sourceId, @sourceName, @kind, @packs, @packSize, @change, @after, @userId, @userName)`
  ).run({
    fridgeId: item.id,
    fridgeName: item.name,
    sourceId: source ? source.id : null,
    sourceName: source ? source.name : null,
    kind,
    packs,
    packSize,
    change,
    after,
    userId: user.id,
    userName: user.name,
  });
}

function nonNegative(value, label, errors, { required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) errors.push(`${label} is required.`);
    return undefined;
  }
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) {
    errors.push(`${label} must be zero or more.`);
    return undefined;
  }
  return num;
}

// ---- Fridge items ---------------------------------------------------------

router.get('/items', (req, res) => {
  const rows = db
    .prepare(
      `SELECT f.*, s.name AS source_name, s.quantity AS source_quantity, s.cost_price AS source_cost
       FROM products f
       LEFT JOIN products s ON s.id = f.source_product_id AND s.location = 'shop'
       WHERE f.location = 'fridge'
       ORDER BY (f.source_product_id IS NULL), f.name COLLATE NOCASE`
    )
    .all();
  res.json(rows.map(toFridgeItem));
});

router.post('/items', (req, res) => {
  const body = req.body || {};
  const errors = [];
  const fromPack = body.mode !== 'direct';

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) errors.push('Fridge name is required.');
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : null;
  const sellingPrice = nonNegative(body.sellingPrice, 'Selling price', errors);
  const openingStock = nonNegative(body.openingStock, 'Opening stock', errors, { required: false }) || 0;

  let source = null;
  let packSize = null;
  let costPrice;
  if (fromPack) {
    source = getShopProduct(Number(body.sourceProductId));
    if (!source) errors.push('Choose the shop product this comes from.');
    packSize = Number(body.packSize);
    if (!(packSize > 0)) errors.push('Items in each pack must be more than zero.');
    if (source && packSize > 0) costPrice = round2(source.cost_price / packSize);
  } else {
    costPrice = nonNegative(body.costPrice, 'Cost each', errors);
  }
  if (errors.length) return res.status(400).json({ errors });

  let id;
  db.exec('BEGIN');
  try {
    const result = db
      .prepare(
        `INSERT INTO products (name, unit, cost_price, selling_price, quantity, category, location, source_product_id, pack_size)
         VALUES (@name, NULL, @costPrice, @sellingPrice, @quantity, @category, 'fridge', @sourceId, @packSize)`
      )
      .run({
        name,
        costPrice,
        sellingPrice,
        quantity: openingStock,
        category: category || (source ? source.category : null),
        sourceId: source ? source.id : null,
        packSize,
      });
    id = Number(result.lastInsertRowid);
    if (openingStock > 0) {
      recordMovement(req.user, { id, name }, { kind: 'opening', change: openingStock });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Could not add fridge item: ' + err.message });
  }

  logActivity(req.user, 'fridge_item_created', {
    productName: name,
    sellingPrice,
    costPrice,
    openingStock,
    sourceProductName: source ? source.name : null,
    packSize,
  });
  res.status(201).json(fetchFridgeItem(id));
});

router.put('/items/:id', (req, res) => {
  const existing = getFridgeItem(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Fridge item not found.' });

  const body = req.body || {};
  const errors = [];
  const name = body.name !== undefined ? String(body.name).trim() : existing.name;
  if (!name) errors.push('Fridge name is required.');
  const category = body.category !== undefined ? (String(body.category || '').trim() || null) : existing.category;
  const sellingPrice = body.sellingPrice !== undefined ? nonNegative(body.sellingPrice, 'Selling price', errors) : existing.selling_price;
  const costPrice = body.costPrice !== undefined ? nonNegative(body.costPrice, 'Cost each', errors) : existing.cost_price;
  const quantity = body.quantity !== undefined ? nonNegative(body.quantity, 'Count in fridge', errors) : existing.quantity;
  let packSize = existing.pack_size;
  if (existing.source_product_id && body.packSize !== undefined) {
    packSize = Number(body.packSize);
    if (!(packSize > 0)) errors.push('Items in each pack must be more than zero.');
  }
  if (errors.length) return res.status(400).json({ errors });

  const changes = {};
  const compare = [
    ['name', existing.name, name],
    ['category', existing.category, category],
    ['sellingPrice', existing.selling_price, sellingPrice],
    ['costPrice', existing.cost_price, costPrice],
    ['quantity', existing.quantity, quantity],
    ['packSize', existing.pack_size, packSize],
  ];
  for (const [field, before, after] of compare) {
    if (before !== after) changes[field] = { from: before, to: after };
  }

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE products
       SET name = @name, category = @category, selling_price = @sellingPrice, cost_price = @costPrice,
           quantity = @quantity, pack_size = @packSize, updated_at = datetime('now')
       WHERE id = @id`
    ).run({ name, category, sellingPrice, costPrice, quantity, packSize, id: existing.id });
    if (changes.quantity) {
      recordMovement(req.user, { id: existing.id, name }, { kind: 'adjust', change: round2(quantity - existing.quantity) });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Could not save fridge item: ' + err.message });
  }

  if (Object.keys(changes).length) {
    logActivity(req.user, 'fridge_item_edited', { productName: name, productId: existing.id, changes });
  }
  res.json(fetchFridgeItem(existing.id));
});

router.post('/items/:id/add-stock', (req, res) => {
  const existing = getFridgeItem(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Fridge item not found.' });

  const quantity = Number(req.body && req.body.quantity);
  if (!(quantity > 0)) return res.status(400).json({ errors: ['Quantity to add must be more than zero.'] });

  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE products SET quantity = quantity + ?, updated_at = datetime('now') WHERE id = ?`).run(quantity, existing.id);
    recordMovement(req.user, existing, { kind: 'add', change: quantity });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Could not add stock: ' + err.message });
  }

  logActivity(req.user, 'fridge_stock_added', { productName: existing.name, productId: existing.id, quantityAdded: quantity });
  res.json(fetchFridgeItem(existing.id));
});

// Count what is physically in the fridge and set the numbers. Shop stock is not touched.
router.post('/count', (req, res) => {
  const counts = Array.isArray(req.body && req.body.counts) ? req.body.counts : [];
  const errors = [];
  const planned = [];
  for (const c of counts) {
    const item = getFridgeItem(Number(c.id));
    if (!item) continue;
    const qty = Number(c.quantity);
    if (c.quantity === '' || c.quantity == null || Number.isNaN(qty) || qty < 0) {
      errors.push(`Enter a count of 0 or more for "${item.name}".`);
      continue;
    }
    if (round2(qty) !== round2(item.quantity)) planned.push({ item, qty: round2(qty) });
  }
  if (errors.length) return res.status(400).json({ errors });

  db.exec('BEGIN');
  try {
    for (const { item, qty } of planned) {
      const hadHistory = db.prepare('SELECT 1 FROM fridge_movements WHERE fridge_product_id = ? LIMIT 1').get(item.id);
      db.prepare(`UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(qty, item.id);
      recordMovement(req.user, item, { kind: hadHistory ? 'adjust' : 'opening', change: round2(qty - item.quantity) });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Could not save the count: ' + err.message });
  }
  if (planned.length) {
    logActivity(req.user, 'fridge_counted', {
      items: planned.map(({ item, qty }) => ({ productName: item.name, from: item.quantity, to: qty })),
    });
  }
  res.json({ changed: planned.length });
});

router.delete('/items/:id', requireOwner, (req, res) => {
  const existing = getFridgeItem(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Fridge item not found.' });
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.id);
  logActivity(req.user, 'fridge_item_deleted', { productName: existing.name, productId: existing.id });
  res.status(204).end();
});

// ---- Move packs from the shop into the fridge ------------------------------

router.post('/move', (req, res) => {
  const body = req.body || {};
  const item = getFridgeItem(Number(body.fridgeItemId));
  if (!item) return res.status(400).json({ errors: ['Choose a fridge item.'] });
  if (!item.source_product_id) {
    return res.status(400).json({ errors: [`"${item.name}" is added directly, not from a shop pack. Use Add stock instead.`] });
  }
  const source = getShopProduct(item.source_product_id);
  if (!source) {
    return res.status(400).json({ errors: [`The shop product for "${item.name}" no longer exists.`] });
  }

  // Move by packs (1, 0.5, 2.5 ...) or by bottles (e.g. 7 out of a pack of 12).
  const byBottles = body.bottles !== undefined && body.bottles !== null && body.bottles !== '';
  const packSize = Number(body.packSize ?? item.pack_size);
  const errors = [];
  if (!(packSize > 0)) errors.push('Items in each pack must be more than zero.');
  let packs;
  let bottles;
  if (byBottles) {
    bottles = Number(body.bottles);
    if (!(bottles > 0)) errors.push('Bottles to move must be more than zero.');
    if (packSize > 0) packs = round2(bottles / packSize);
  } else {
    packs = Number(body.packs);
    if (!(packs > 0)) errors.push('Packs to move must be more than zero.');
  }
  if (errors.length) return res.status(400).json({ errors });
  if (byBottles && !(packs > 0)) packs = 0.01;
  if (packs > round2(source.quantity) + 0.001) {
    return res.status(400).json({
      errors: [`Not enough "${source.name}" in the shop (have ${source.quantity} pack(s), moving ${packs}).`],
    });
  }

  const added = byBottles ? round2(bottles) : round2(packs * packSize);
  const newCostEach = source.cost_price / packSize;
  const oldQty = Math.max(item.quantity, 0);
  const newQty = oldQty + added;
  // Blend the cost of what's already in the fridge with the new bottles.
  const blendedCost = round2(newQty > 0 ? (oldQty * item.cost_price + added * newCostEach) / newQty : newCostEach);

  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE products SET quantity = MAX(ROUND(quantity - ?, 2), 0), updated_at = datetime('now') WHERE id = ?`).run(packs, source.id);
    db.prepare(
      `UPDATE products SET quantity = quantity + @added, cost_price = @cost, pack_size = @packSize, updated_at = datetime('now')
       WHERE id = @id`
    ).run({ added, cost: blendedCost, packSize, id: item.id });
    recordMovement(req.user, item, { kind: 'move', change: added, packs, packSize, source });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Could not move to fridge: ' + err.message });
  }

  logActivity(req.user, 'moved_to_fridge', {
    productName: item.name,
    sourceProductName: source.name,
    packs,
    packSize,
    quantityAdded: added,
  });
  res.json(fetchFridgeItem(item.id));
});

router.get('/movements', (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 200);
  const rows = db.prepare('SELECT * FROM fridge_movements ORDER BY id DESC LIMIT ?').all(limit);
  res.json(
    rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      fridgeProductName: r.fridge_product_name,
      sourceProductName: r.source_product_name,
      packs: r.packs,
      packSize: r.pack_size,
      quantityChange: r.quantity_change,
      quantityAfter: r.quantity_after,
      userName: r.user_name,
      createdAt: r.created_at,
    }))
  );
});

// ---- Numbers for the fridge pages ----------------------------------------

router.get('/summary', (req, res) => {
  const today = db
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS count
       FROM sales WHERE channel = 'fridge' AND date(created_at) = date('now')`
    )
    .get();
  const itemsSoldToday = db
    .prepare(
      `SELECT COALESCE(SUM(si.quantity), 0) AS value
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
       WHERE s.channel = 'fridge' AND date(s.created_at) = date('now')`
    )
    .get().value;
  const month = db
    .prepare(
      `SELECT COALESCE(SUM(total), 0) AS value FROM sales
       WHERE channel = 'fridge' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`
    )
    .get().value;
  const stock = db
    .prepare(
      `SELECT COALESCE(SUM(quantity), 0) AS pieces, COUNT(*) AS items,
              COALESCE(SUM(quantity * cost_price), 0) AS value,
              SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END) AS out_of_stock,
              SUM(CASE WHEN quantity > 0 AND quantity <= 5 THEN 1 ELSE 0 END) AS low
       FROM products WHERE location = 'fridge'`
    )
    .get();

  res.json({
    salesToday: round2(today.total),
    salesCountToday: today.count,
    itemsSoldToday,
    salesThisMonth: round2(month),
    piecesInFridge: stock.pieces,
    itemCount: stock.items,
    stockValue: round2(stock.value),
    outOfStockCount: stock.out_of_stock || 0,
    lowStockCount: stock.low || 0,
  });
});

module.exports = router;
