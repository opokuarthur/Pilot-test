const express = require('express');
const { db } = require('../db');
const {
  createCredentials,
  validateCredential,
  destroyUserSessions,
  lockRemainingMs,
  clearFailedAttempts,
} = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

function toEmployee(r) {
  return {
    id: r.id,
    name: r.name,
    createdAt: r.created_at,
    credentialType: r.credential_type,
    mustChange: !!r.must_change_credential,
    lockedForMs: lockRemainingMs(r),
    failedAttempts: r.failed_attempts,
  };
}

function loadEmployee(id) {
  return db.prepare("SELECT * FROM users WHERE id = ? AND role = 'employee'").get(id);
}

router.get('/', (req, res) => {
  const rows = db.prepare("SELECT * FROM users WHERE role = 'employee' ORDER BY name COLLATE NOCASE").all();
  res.json(rows.map(toEmployee));
});

// The owner sets a temporary PIN/password; the employee chooses their own at first login.
router.post('/', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const credentialType = req.body.credentialType === 'password' ? 'password' : 'pin';
  const secret = String(req.body.secret ?? req.body.pin ?? '');

  const errors = [];
  if (!name) errors.push('Name is required.');
  const problem = validateCredential(credentialType, secret);
  if (problem) errors.push(problem);
  if (errors.length) return res.status(400).json({ errors });

  const { salt, hash } = createCredentials(secret);
  try {
    const result = db
      .prepare(
        `INSERT INTO users (name, role, pin_hash, pin_salt, credential_type, must_change_credential)
         VALUES (?, 'employee', ?, ?, ?, 1)`
      )
      .run(name, hash, salt, credentialType);
    logActivity(req.user, 'employee_added', { employeeName: name });
    res.status(201).json(toEmployee(loadEmployee(result.lastInsertRowid)));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(400).json({ errors: ['An account with this name already exists.'] });
    }
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', (req, res) => {
  const existing = loadEmployee(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Employee account not found.' });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
  if (!name) return res.status(400).json({ errors: ['Name is required.'] });

  const secret = req.body.secret ?? req.body.pin;
  const resetting = secret !== undefined && secret !== null && secret !== '';
  let credentialType = existing.credential_type;
  let hash = existing.pin_hash;
  let salt = existing.pin_salt;
  if (resetting) {
    credentialType = req.body.credentialType === 'password' ? 'password' : 'pin';
    const problem = validateCredential(credentialType, String(secret));
    if (problem) return res.status(400).json({ errors: [problem] });
    ({ hash, salt } = createCredentials(String(secret)));
  }

  try {
    db.prepare(
      `UPDATE users SET name = ?, pin_hash = ?, pin_salt = ?, credential_type = ?,
         must_change_credential = CASE WHEN ? THEN 1 ELSE must_change_credential END
       WHERE id = ?`
    ).run(name, hash, salt, credentialType, resetting ? 1 : 0, existing.id);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(400).json({ errors: ['An account with this name already exists.'] });
    }
    return res.status(500).json({ error: err.message });
  }

  if (resetting) {
    clearFailedAttempts(existing.id);
    destroyUserSessions(existing.id);
    logActivity(req.user, 'employee_credential_reset', { employeeName: name, credentialType });
  }
  if (name !== existing.name) {
    logActivity(req.user, 'employee_updated', { employeeName: name, previousName: existing.name });
  }
  res.json(toEmployee(loadEmployee(existing.id)));
});

router.post('/:id/unlock', (req, res) => {
  const existing = loadEmployee(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Employee account not found.' });
  clearFailedAttempts(existing.id);
  logActivity(req.user, 'employee_unlocked', { employeeName: existing.name });
  res.json(toEmployee(loadEmployee(existing.id)));
});

router.delete('/:id', (req, res) => {
  const existing = loadEmployee(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Employee account not found.' });

  db.prepare('DELETE FROM users WHERE id = ?').run(existing.id);
  logActivity(req.user, 'employee_removed', { employeeName: existing.name });
  res.status(204).end();
});

module.exports = router;
