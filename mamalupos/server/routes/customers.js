const express = require('express');
const { db } = require('../db');
const { logActivity } = require('../lib/activity');

const router = express.Router();

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function openingLabel(note) {
  return note ? `Opening balance (${note})` : 'Opening balance';
}

// Money the customer already owed before the shop started using the app.
// Stored as a credit "sale" with no items, so it shows in Credit and can be collected,
// but it is never counted as revenue.
function addOpeningBalance(req, customerName, body) {
  const amount = round2(Number(body.amount));
  if (!(amount > 0)) return { errors: ['Enter the amount they owe (more than ¢0).'] };
  const note = body.note ? String(body.note).trim().slice(0, 200) || null : null;
  let createdAt = null;
  if (body.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return { errors: ['Choose a valid date.'] };
    createdAt = `${body.date} 12:00:00`;
  }
  const result = db
    .prepare(
      `INSERT INTO sales (subtotal, discount_total, total, payment_method, payment_status, amount_paid,
                          customer_name, channel, kind, note, user_id, user_name, created_at)
       VALUES (@amount, 0, @amount, 'other', 'credit', 0, @customerName, 'shop', 'opening_balance', @note,
               @userId, @userName, COALESCE(@createdAt, datetime('now')))`
    )
    .run({
      amount,
      customerName,
      note,
      userId: req.user ? req.user.id : null,
      userName: req.user ? req.user.name : null,
      createdAt,
    });
  logActivity(req.user, 'opening_balance_added', {
    saleId: Number(result.lastInsertRowid),
    customerName,
    amount,
    note,
  });
  return { errors: [], id: Number(result.lastInsertRowid) };
}

function toCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

router.get('/names', (req, res) => {
  const rows = db.prepare('SELECT name FROM customers ORDER BY name COLLATE NOCASE').all();
  res.json(rows.map((r) => r.name));
});

router.get('/', (req, res) => {
  const q = (req.query.q || '').trim();
  const rows = q
    ? db.prepare('SELECT * FROM customers WHERE name LIKE ? OR phone LIKE ? ORDER BY name COLLATE NOCASE').all(`%${q}%`, `%${q}%`)
    : db.prepare('SELECT * FROM customers ORDER BY name COLLATE NOCASE').all();

  const stats = db.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN kind = 'sale' THEN total ELSE 0 END), 0) AS totalSales,
       COALESCE(SUM(CASE WHEN payment_status != 'paid' THEN total - amount_paid ELSE 0 END), 0) AS outstanding,
       MAX(CASE WHEN kind = 'sale' THEN created_at END) AS lastSaleAt
     FROM sales WHERE customer_name = ? COLLATE NOCASE`
  );

  res.json(
    rows.map((row) => {
      const s = stats.get(row.name);
      return {
        ...toCustomer(row),
        totalSales: round2(s.totalSales),
        outstanding: round2(s.outstanding),
        lastSaleAt: s.lastSaleAt,
      };
    })
  );
});

router.get('/:id', (req, res) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const sales = db
    .prepare(
      `SELECT s.*, GROUP_CONCAT(si.product_name || ' x' || si.quantity, ', ') AS items_summary
       FROM sales s LEFT JOIN sale_items si ON si.sale_id = s.id
       WHERE s.customer_name = ? COLLATE NOCASE
       GROUP BY s.id ORDER BY s.created_at DESC`
    )
    .all(customer.name);

  const invoices = db
    .prepare('SELECT * FROM invoices WHERE customer_name = ? COLLATE NOCASE ORDER BY created_at DESC')
    .all(customer.name);

  res.json({
    ...toCustomer(customer),
    sales: sales.map((s) => ({
      id: s.id,
      createdAt: s.created_at,
      itemsSummary: s.kind === 'opening_balance' ? openingLabel(s.note) : s.items_summary || '',
      kind: s.kind,
      paymentStatus: s.payment_status,
      total: s.total,
      amountPaid: s.amount_paid,
      outstanding: round2(s.total - s.amount_paid),
    })),
    invoices: invoices.map((i) => ({
      id: i.id,
      invoiceNumber: i.invoice_number,
      issueDate: i.issue_date,
      total: i.total,
    })),
  });
});

router.post('/', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) return res.status(400).json({ errors: ['Customer name is required.'] });

  const phone = req.body.phone ? String(req.body.phone).trim() : null;
  const notes = req.body.notes ? String(req.body.notes).trim() : null;

  const hasOpening = req.body.openingBalance !== undefined && String(req.body.openingBalance).trim() !== '' &&
    Number(req.body.openingBalance) !== 0;
  if (hasOpening && !(Number(req.body.openingBalance) > 0)) {
    return res.status(400).json({ errors: ['"Already owes" must be an amount more than ¢0, or left empty.'] });
  }

  db.exec('BEGIN');
  try {
    const result = db
      .prepare('INSERT INTO customers (name, phone, notes) VALUES (?, ?, ?)')
      .run(name, phone, notes);
    if (hasOpening) {
      const opening = addOpeningBalance(req, name, {
        amount: req.body.openingBalance,
        note: req.body.openingNote,
        date: req.body.openingDate,
      });
      if (opening.errors.length) {
        db.exec('ROLLBACK');
        return res.status(400).json({ errors: opening.errors });
      }
    }
    db.exec('COMMIT');
    const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(toCustomer(row));
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* already rolled back */
    }
    if (String(err.message).includes('UNIQUE')) {
      return res.status(400).json({ errors: ['A customer with this name already exists.'] });
    }
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/opening-balance', (req, res) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });
  const result = addOpeningBalance(req, customer.name, req.body || {});
  if (result.errors.length) return res.status(400).json({ errors: result.errors });
  res.status(201).json({ id: result.id });
});

router.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) return res.status(400).json({ errors: ['Customer name is required.'] });

  const phone = req.body.phone !== undefined ? (req.body.phone ? String(req.body.phone).trim() : null) : existing.phone;
  const notes = req.body.notes !== undefined ? (req.body.notes ? String(req.body.notes).trim() : null) : existing.notes;

  try {
    db.prepare('UPDATE customers SET name = ?, phone = ?, notes = ? WHERE id = ?').run(name, phone, notes, req.params.id);
    const row = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
    res.json(toCustomer(row));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(400).json({ errors: ['A customer with this name already exists.'] });
    }
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  const result = db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Customer not found.' });
  res.status(204).end();
});

module.exports = router;
