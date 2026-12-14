const express = require('express');
const { db } = require('../db');
const { createPinCredentials } = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

const PIN_PATTERN = /^\d{4,6}$/;

router.get('/', (req, res) => {
  const rows = db
    .prepare("SELECT id, name, role, created_at FROM users WHERE role = 'employee' ORDER BY name COLLATE NOCASE")
    .all();
  res.json(rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at })));
});

router.post('/', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const pin = String(req.body.pin || '');

  const errors = [];
  if (!name) errors.push('Name is required.');
  if (!PIN_PATTERN.test(pin)) errors.push('PIN must be 4 to 6 digits.');
  if (errors.length) return res.status(400).json({ errors });

  const { salt, hash } = createPinCredentials(pin);
  try {
    const result = db
      .prepare("INSERT INTO users (name, role, pin_hash, pin_salt) VALUES (?, 'employee', ?, ?)")
      .run(name, hash, salt);
    logActivity(req.user, 'employee_added', { employeeName: name });
    const row = db.prepare('SELECT id, name, role, created_at FROM users WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ id: row.id, name: row.name, createdAt: row.created_at });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(400).json({ errors: ['An account with this name already exists.'] });
    }
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', (req, res) => {
  const existing = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'employee'").get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Employee account not found.' });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) return res.status(400).json({ errors: ['Name is required.'] });

  let pinHash = existing.pin_hash;
  let pinSalt = existing.pin_salt;
  if (req.body.pin !== undefined && req.body.pin !== '') {
    const pin = String(req.body.pin);
    if (!PIN_PATTERN.test(pin)) return res.status(400).json({ errors: ['PIN must be 4 to 6 digits.'] });
    const creds = createPinCredentials(pin);
    pinHash = creds.hash;
    pinSalt = creds.salt;
  }

  try {
    db.prepare('UPDATE users SET name = ?, pin_hash = ?, pin_salt = ? WHERE id = ?').run(
      name, pinHash, pinSalt, req.params.id
    );
    logActivity(req.user, 'employee_updated', { employeeName: name });
    const row = db.prepare('SELECT id, name, role, created_at FROM users WHERE id = ?').get(req.params.id);
    res.json({ id: row.id, name: row.name, createdAt: row.created_at });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(400).json({ errors: ['An account with this name already exists.'] });
    }
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  const existing = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'employee'").get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Employee account not found.' });

  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  logActivity(req.user, 'employee_removed', { employeeName: existing.name });
  res.status(204).end();
});

module.exports = router;
