const express = require('express');
const { db } = require('../db');

const router = express.Router();

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function validateItems(items) {
  const errors = [];
  if (!Array.isArray(items) || items.length === 0) {
    return { errors: ['Add at least one line item.'], parsed: [] };
  }

  const parsed = [];
  for (const [index, item] of items.entries()) {
    const label = `Item ${index + 1}`;
    const description = typeof item.description === 'string' ? item.description.trim() : '';
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    const discount = Number(item.discount) || 0;

    if (!description) {
      errors.push(`${label}: description is required.`);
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

    parsed.push({ description, quantity, unitPrice, discount, lineTotal: round2(lineSubtotal - discount) });
  }

  return { errors, parsed };
}

function toInvoiceSummary(row) {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    customerName: row.customer_name,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    total: row.total,
    createdAt: row.created_at,
  };
}

function toInvoiceDetail(row, items) {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    customerName: row.customer_name,
    customerContact: row.customer_contact,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    notes: row.notes,
    subtotal: row.subtotal,
    discountTotal: row.discount_total,
    total: row.total,
    createdAt: row.created_at,
    items: items.map((i) => ({
      description: i.description,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      discount: i.discount,
      lineTotal: i.line_total,
    })),
  };
}

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM invoices ORDER BY created_at DESC').all();
  res.json(rows.map(toInvoiceSummary));
});

router.get('/:id', (req, res) => {
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
  const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(invoice.id);
  res.json(toInvoiceDetail(invoice, items));
});

router.post('/', (req, res) => {
  const customerName = typeof req.body.customerName === 'string' ? req.body.customerName.trim() : '';
  const customerContact = req.body.customerContact ? String(req.body.customerContact).trim() : null;
  const issueDate = req.body.issueDate;
  const dueDate = req.body.dueDate ? String(req.body.dueDate).trim() : null;
  const notes = req.body.notes ? String(req.body.notes).trim() : null;

  const errors = [];
  if (!customerName) errors.push('Customer name is required.');
  if (!issueDate || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) errors.push('A valid issue date is required.');

  const { errors: itemErrors, parsed } = validateItems(req.body.items);
  errors.push(...itemErrors);
  if (errors.length) return res.status(400).json({ errors });

  const subtotal = parsed.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const discountTotal = parsed.reduce((sum, i) => sum + i.discount, 0);
  const total = round2(subtotal - discountTotal);

  db.exec('BEGIN');
  try {
    const result = db
      .prepare(
        `INSERT INTO invoices (customer_name, customer_contact, issue_date, due_date, notes, subtotal, discount_total, total)
         VALUES (@customerName, @customerContact, @issueDate, @dueDate, @notes, @subtotal, @discountTotal, @total)`
      )
      .run({ customerName, customerContact, issueDate, dueDate, notes, subtotal: round2(subtotal), discountTotal: round2(discountTotal), total });

    const invoiceId = result.lastInsertRowid;
    const invoiceNumber = `INV-${String(invoiceId).padStart(5, '0')}`;
    db.prepare('UPDATE invoices SET invoice_number = ? WHERE id = ?').run(invoiceNumber, invoiceId);

    const insertItem = db.prepare(
      `INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, discount, line_total)
       VALUES (@invoiceId, @description, @quantity, @unitPrice, @discount, @lineTotal)`
    );
    for (const item of parsed) {
      insertItem.run({ invoiceId, ...item });
    }

    db.exec('COMMIT');

    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
    const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(invoiceId);
    res.status(201).json(toInvoiceDetail(invoice, items));
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Could not create invoice: ' + err.message });
  }
});

router.delete('/:id', (req, res) => {
  const result = db.prepare('DELETE FROM invoices WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Invoice not found.' });
  res.status(204).end();
});

module.exports = router;
