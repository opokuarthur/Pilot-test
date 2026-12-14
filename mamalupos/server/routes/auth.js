const express = require('express');
const { db } = require('../db');
const {
  createPinCredentials,
  verifyPin,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  destroySession,
} = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

const PIN_PATTERN = /^\d{4,6}$/;

router.get('/users', (req, res) => {
  const rows = db.prepare('SELECT id, name, role FROM users ORDER BY role, name COLLATE NOCASE').all();
  res.json(rows);
});

router.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not logged in.' });
  res.json(req.user);
});

router.post('/setup-owner', (req, res) => {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (existing > 0) {
    return res.status(403).json({ errors: ['Setup has already been completed.'] });
  }

  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const pin = String(req.body.pin || '');

  const errors = [];
  if (!name) errors.push('Name is required.');
  if (!PIN_PATTERN.test(pin)) errors.push('PIN must be 4 to 6 digits.');
  if (errors.length) return res.status(400).json({ errors });

  const { salt, hash } = createPinCredentials(pin);
  const result = db
    .prepare('INSERT INTO users (name, role, pin_hash, pin_salt) VALUES (?, ?, ?, ?)')
    .run(name, 'owner', hash, salt);

  const user = { id: result.lastInsertRowid, name, role: 'owner' };
  const token = createSession(user.id);
  setSessionCookie(res, token);
  logActivity(user, 'account_setup', { role: 'owner' });
  res.status(201).json(user);
});

router.post('/login', (req, res) => {
  const userId = Number(req.body.userId);
  const pin = String(req.body.pin || '');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user || !verifyPin(pin, user.pin_salt, user.pin_hash)) {
    return res.status(401).json({ errors: ['Incorrect PIN.'] });
  }

  const token = createSession(user.id);
  setSessionCookie(res, token);
  const publicUser = { id: user.id, name: user.name, role: user.role };
  logActivity(publicUser, 'login', null);
  res.json(publicUser);
});

router.post('/logout', (req, res) => {
  if (req.user) logActivity(req.user, 'logout', null);
  if (req.sessionToken) destroySession(req.sessionToken);
  clearSessionCookie(res);
  res.status(204).end();
});

module.exports = router;
