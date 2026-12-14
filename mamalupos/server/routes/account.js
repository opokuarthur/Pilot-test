// "My Account": things every logged-in person can do for their own login.
const express = require('express');
const { db, backupBeforeReset, saveToMainFile } = require('../db');
const {
  createCredentials,
  verifySecret,
  validateCredential,
  credentialLabel,
  issueRecoveryCode,
  lockRemainingMs,
  describeWait,
  recordFailedAttempt,
  clearFailedAttempts,
  triesLeftBeforeLock,
  destroyUserSessions,
} = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

function loadUser(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

/** Checks the person's current PIN/password, with the same wrong-guess limits as the login screen. */
function checkCurrentSecret(req, res, user) {
  if (lockRemainingMs(user) > 0) {
    res.status(429).json({ errors: [`Too many wrong tries. Try again in ${describeWait(lockRemainingMs(user))}.`] });
    return false;
  }
  if (!verifySecret(String(req.body.currentSecret ?? ''), user.pin_salt, user.pin_hash)) {
    const { attempts, lockedMs } = recordFailedAttempt(user);
    logActivity(req.user, 'login_failed', { attempts, via: 'My Account' });
    if (lockedMs) {
      logActivity(req.user, 'account_locked', { minutes: Math.round(lockedMs / 60000), attempts });
      res.status(429).json({ errors: [`Too many wrong tries. Locked for ${describeWait(lockedMs)}.`] });
    } else {
      const left = triesLeftBeforeLock(attempts);
      res.status(400).json({
        errors: [`Your current ${credentialLabel(user.credential_type)} is wrong.${left <= 2 ? ` ${left} more wrong ${left === 1 ? 'try' : 'tries'} and the account locks for a while.` : ''}`],
      });
    }
    return false;
  }
  clearFailedAttempts(user.id);
  return true;
}

function describeDevice(userAgent) {
  const ua = String(userAgent || '');
  let device = 'Computer';
  if (/iPhone/i.test(ua)) device = 'iPhone';
  else if (/iPad/i.test(ua)) device = 'iPad';
  else if (/Android/i.test(ua)) device = /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet';
  else if (/Windows/i.test(ua)) device = 'Windows computer';
  else if (/Macintosh|Mac OS X/i.test(ua)) device = 'Mac';
  let browser = '';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  return browser ? `${browser} on ${device}` : device;
}

router.get('/', (req, res) => {
  const user = loadUser(req.user.id);
  res.json({
    id: user.id,
    name: user.name,
    role: user.role,
    credentialType: user.credential_type,
    mustChange: !!user.must_change_credential,
    hasRecoveryCode: !!user.recovery_hash,
  });
});

router.post('/credential', (req, res) => {
  const user = loadUser(req.user.id);
  const credentialType = req.body.credentialType === 'password' ? 'password' : 'pin';
  const secret = String(req.body.secret ?? '');

  const problem = validateCredential(credentialType, secret);
  if (problem) return res.status(400).json({ errors: [problem] });
  if (!checkCurrentSecret(req, res, user)) return;
  if (verifySecret(secret, user.pin_salt, user.pin_hash)) {
    return res.status(400).json({ errors: [`Choose a ${credentialLabel(credentialType)} different from your current one.`] });
  }

  const { salt, hash } = createCredentials(secret);
  db.prepare(
    'UPDATE users SET pin_hash = ?, pin_salt = ?, credential_type = ?, must_change_credential = 0 WHERE id = ?'
  ).run(hash, salt, credentialType, user.id);
  // Anyone who knew the old one is logged out everywhere else.
  const loggedOut = destroyUserSessions(user.id, { exceptToken: req.sessionToken });

  // The owner gets a recovery code the first time (and keeps her existing one after that).
  let recoveryCode = null;
  if (user.role === 'owner' && !user.recovery_hash) recoveryCode = issueRecoveryCode(user.id);

  logActivity(req.user, 'credential_changed', { credentialType, otherDevicesLoggedOut: loggedOut });
  res.json({ credentialType, recoveryCode, otherDevicesLoggedOut: loggedOut });
});

router.post('/recovery-code', (req, res) => {
  if (req.user.role !== 'owner') return res.status(403).json({ error: 'Only the owner has a recovery code.' });
  const user = loadUser(req.user.id);
  if (!checkCurrentSecret(req, res, user)) return;
  const recoveryCode = issueRecoveryCode(user.id);
  logActivity(req.user, 'recovery_code_created', null);
  res.json({ recoveryCode });
});

router.get('/sessions', (req, res) => {
  const rows = db
    .prepare('SELECT token, created_at, last_seen_at, user_agent FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC')
    .all(req.user.id);
  res.json(
    rows.map((r) => ({
      device: describeDevice(r.user_agent),
      loggedInAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      current: r.token === req.sessionToken,
    }))
  );
});

router.post('/sessions/logout-others', (req, res) => {
  const count = destroyUserSessions(req.user.id, { exceptToken: req.sessionToken });
  logActivity(req.user, 'logged_out_other_devices', { count });
  res.json({ loggedOut: count });
});

// ---- Start Fresh (owner only) ----------------------------------------------------------
// Everything the shop has entered. Logins (users, sessions) are kept.
// Ordered so rows that point at other rows are deleted first.
const BUSINESS_TABLES = [
  'sale_items',
  'invoice_items',
  'sales',
  'invoices',
  'fridge_movements',
  'day_closures',
  'expenses',
  'products',
  'customers',
  'activity_log',
];
const RESET_WORD = 'RESET';

function countData() {
  const count = (sql) => db.prepare(sql).get().n;
  return {
    products: count("SELECT COUNT(*) AS n FROM products WHERE location = 'shop'"),
    fridgeItems: count("SELECT COUNT(*) AS n FROM products WHERE location = 'fridge'"),
    sales: count('SELECT COUNT(*) AS n FROM sales'),
    expenses: count('SELECT COUNT(*) AS n FROM expenses'),
    customers: count('SELECT COUNT(*) AS n FROM customers'),
    invoices: count('SELECT COUNT(*) AS n FROM invoices'),
    activity: count('SELECT COUNT(*) AS n FROM activity_log'),
    employees: count("SELECT COUNT(*) AS n FROM users WHERE role = 'employee'"),
  };
}

function ownerOnly(req, res) {
  if (req.user.role !== 'owner') {
    res.status(403).json({ error: 'Only the owner can reset the data.' });
    return false;
  }
  if (req.user.mustChange) {
    res.status(403).json({ error: 'Choose your own PIN or password first.', mustChange: true });
    return false;
  }
  return true;
}

router.get('/data-counts', (req, res) => {
  if (!ownerOnly(req, res)) return;
  res.json(countData());
});

router.post('/reset-data', async (req, res) => {
  if (!ownerOnly(req, res)) return;
  if (String(req.body.confirmWord ?? '').trim().toUpperCase() !== RESET_WORD) {
    return res.status(400).json({ errors: [`Type ${RESET_WORD} in the box to confirm.`] });
  }
  const user = loadUser(req.user.id);
  if (!checkCurrentSecret(req, res, user)) return;
  const removeEmployees = req.body.removeEmployees === true;
  const before = countData();

  // Keep a full copy first, so the reset can be undone.
  let backupFile;
  try {
    backupFile = await backupBeforeReset();
  } catch (err) {
    console.error('Backup before reset failed:', err.message);
    return res.status(500).json({ error: 'Could not make a backup copy first, so nothing was deleted.' });
  }

  try {
    db.exec('BEGIN');
    for (const table of BUSINESS_TABLES) db.exec(`DELETE FROM ${table}`);
    if (removeEmployees) db.exec("DELETE FROM users WHERE role = 'employee'");
    // Start numbering again from 1 (sale #1, invoice #1, ...).
    const names = BUSINESS_TABLES.map((t) => `'${t}'`).join(', ');
    db.exec(`DELETE FROM sqlite_sequence WHERE name IN (${names})`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Reset failed:', err.message);
    return res.status(500).json({ error: 'The reset failed, so nothing was deleted.' });
  }
  saveToMainFile();

  logActivity(req.user, 'data_reset', { backupFile, removedEmployees: removeEmployees, before });
  res.json({ backupFile, removedEmployees: removeEmployees });
});

module.exports = router;
