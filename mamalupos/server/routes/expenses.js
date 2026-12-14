const express = require('express');
const { db } = require('../db');

const router = express.Router();

const PAYMENT_METHODS = ['cash', 'mobile money', 'bank transfer', 'other'];

function toExpense(row) {
  return {
    id: row.id,
    itemName: row.item_name,
    vendor: row.vendor,
    category: row.category,
    amount: row.amount,
    date: row.expense_date,
    paymentMethod: row.payment_method,
    description: row.description,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function validateExpenseInput(body, { partial = false } = {}) {
  const errors = [];
  const out = {};

  if (!partial || body.itemName !== undefined) {
    if (typeof body.itemName !== 'string' || !body.itemName.trim()) {
      errors.push('Item name is required.');
    } else {
      out.itemName = body.itemName.trim();
    }
  }

  if (!partial || body.category !== undefined) {
    if (typeof body.category !== 'string' || !body.category.trim()) {
      errors.push('Category is required.');
    } else {
      out.category = body.category.trim();
    }
  }

  if (!partial || body.date !== undefined) {
    if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      errors.push('A valid date is required.');
    } else {
      out.date = body.date;
    }
  }

  if (!partial || body.amount !== undefined) {
    const amount = Number(body.amount);
    if (Number.isNaN(amount) || amount <= 0) {
      errors.push('Amount must be greater than zero.');
    } else {
      out.amount = amount;
    }
  }

  if (body.vendor !== undefined) {
    out.vendor = body.vendor === null ? null : String(body.vendor).trim() || null;
  }

  if (body.description !== undefined) {
    out.description = body.description === null ? null : String(body.description).trim() || null;
  }

  if (body.notes !== undefined) {
    out.notes = body.notes === null ? null : String(body.notes).trim() || null;
  }

  if (body.paymentMethod !== undefined) {
    out.paymentMethod = PAYMENT_METHODS.includes(body.paymentMethod) ? body.paymentMethod : 'cash';
  }

  return { errors, values: out };
}

router.get('/categories', (req, res) => {
  const rows = db
    .prepare(
      `SELECT DISTINCT category FROM expenses
       WHERE category IS NOT NULL AND TRIM(category) != ''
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
        `SELECT * FROM expenses
         WHERE item_name LIKE ? OR vendor LIKE ? OR category LIKE ?
         ORDER BY expense_date DESC, created_at DESC`
      )
      .all(`%${q}%`, `%${q}%`, `%${q}%`);
  } else {
    rows = db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC, created_at DESC').all();
  }
  res.json(rows.map(toExpense));
});

router.post('/', (req, res) => {
  const { errors, values } = validateExpenseInput(req.body);
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      `INSERT INTO expenses (item_name, vendor, category, amount, expense_date, payment_method, description, notes)
       VALUES (@itemName, @vendor, @category, @amount, @date, @paymentMethod, @description, @notes)`
    )
    .run({
      itemName: values.itemName,
      vendor: values.vendor ?? null,
      category: values.category,
      amount: values.amount,
      date: values.date,
      paymentMethod: values.paymentMethod ?? 'cash',
      description: values.description ?? null,
      notes: values.notes ?? null,
    });

  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(toExpense(row));
});

router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Expense not found.' });

  const { errors, values } = validateExpenseInput(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ errors });

  const merged = {
    itemName: values.itemName ?? existing.item_name,
    vendor: values.vendor !== undefined ? values.vendor : existing.vendor,
    category: values.category ?? existing.category,
    amount: values.amount ?? existing.amount,
    date: values.date ?? existing.expense_date,
    paymentMethod: values.paymentMethod ?? existing.payment_method,
    description: values.description !== undefined ? values.description : existing.description,
    notes: values.notes !== undefined ? values.notes : existing.notes,
  };

  db.prepare(
    `UPDATE expenses
     SET item_name = @itemName, vendor = @vendor, category = @category, amount = @amount,
         expense_date = @date, payment_method = @paymentMethod, description = @description, notes = @notes
     WHERE id = @id`
  ).run({ ...merged, id: req.params.id });

  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  res.json(toExpense(row));
});

router.delete('/:id', (req, res) => {
  const result = db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Expense not found.' });
  res.status(204).end();
});

module.exports = router;
