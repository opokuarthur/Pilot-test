const express = require('express');
const { db } = require('../db');
const {
  createCredentials,
  verifySecret,
  validateCredential,
  credentialLabel,
  issueRecoveryCode,
  verifyRecoveryCode,
  lockRemainingMs,
  describeWait,
  recordFailedAttempt,
  clearFailedAttempts,
  triesLeftBeforeLock,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  destroySession,
  destroyUserSessions,
  requireLogin,
} = require('../lib/auth');
const { logActivity } = require('../lib/activity');

const router = express.Router();

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    credentialType: user.credential_type,
    mustChange: !!user.must_change_credential,
  };
}

function startSession(req, res, user) {
  const token = createSession(user.id, { role: user.role, userAgent: req.get('User-Agent') });
  setSessionCookie(res, token, user.role);
}

function lockedResponse(res, user) {
  return res.status(429).json({
    errors: [`Too many wrong tries for ${user.name}. Try again in ${describeWait(lockRemainingMs(user))}.`],
    lockedForMs: lockRemainingMs(user),
  });
}

/** Handles a wrong PIN/password/recovery code: counts it, logs it, and builds the message. */
function handleWrongGuess(req, res, user, what) {
  const { attempts, lockedMs } = recordFailedAttempt(user);
  const actor = { id: user.id, name: user.name };
  logActivity(actor, what === 'recovery code' ? 'recovery_failed' : 'login_failed', {
    attempts,
    via: what,
  });
  if (lockedMs) {
    logActivity(actor, 'account_locked', { minutes: Math.round(lockedMs / 60000), attempts });
    return res.status(429).json({
      errors: [`Too many wrong tries. ${user.name} is locked for ${describeWait(lockedMs)}.`],
      lockedForMs: lockedMs,
    });
  }
  const left = triesLeftBeforeLock(attempts);
  const warning = left <= 2 ? ` ${left} more wrong ${left === 1 ? 'try' : 'tries'} and the account locks for a while.` : '';
  return res.status(401).json({ errors: [`Wrong ${what}.${warning}`] });
}

router.get('/users', (req, res) => {
  const rows = db
    .prepare('SELECT id, name, role, credential_type FROM users ORDER BY role DESC, name COLLATE NOCASE')
    .all();
  res.json(rows.map((r) => ({ id: r.id, name: r.name, role: r.role, credentialType: r.credential_type })));
});

router.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not logged in.' });
  res.json(req.user);
});

// Called by open pages while someone is using them, so the screen doesn't lock mid-sale.
router.post('/ping', requireLogin, (req, res) => {
  res.status(204).end();
});

router.post('/setup-owner', (req, res) => {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (existing > 0) {
    return res.status(403).json({ errors: ['Setup has already been completed.'] });
  }

  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const credentialType = req.body.credentialType === 'password' ? 'password' : 'pin';
  const secret = String(req.body.secret ?? req.body.pin ?? '');

  const errors = [];
  if (!name) errors.push('Name is required.');
  const problem = validateCredential(credentialType, secret);
  if (problem) errors.push(problem);
  if (errors.length) return res.status(400).json({ errors });

  const { salt, hash } = createCredentials(secret);
  const result = db
    .prepare('INSERT INTO users (name, role, pin_hash, pin_salt, credential_type) VALUES (?, ?, ?, ?, ?)')
    .run(name, 'owner', hash, salt, credentialType);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  const recoveryCode = issueRecoveryCode(user.id);

  startSession(req, res, user);
  logActivity(user, 'account_setup', { role: 'owner', credentialType });
  res.status(201).json({ user: publicUser(user), recoveryCode });
});

router.post('/login', (req, res) => {
  const userId = Number(req.body.userId);
  const secret = String(req.body.secret ?? req.body.pin ?? '');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(401).json({ errors: ['Choose who is logging in.'] });
  if (lockRemainingMs(user) > 0) return lockedResponse(res, user);

  if (!verifySecret(secret, user.pin_salt, user.pin_hash)) {
    return handleWrongGuess(req, res, user, credentialLabel(user.credential_type));
  }

  clearFailedAttempts(user.id);
  startSession(req, res, user);
  logActivity(user, 'login', null);
  res.json(publicUser(user));
});

// Owner forgot her PIN/password: the recovery code lets her set a new one.
router.post('/recover', (req, res) => {
  const owner = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'owner'").get(Number(req.body.userId));
  if (!owner) return res.status(400).json({ errors: ['Only the owner account can use a recovery code.'] });
  if (lockRemainingMs(owner) > 0) return lockedResponse(res, owner);
  if (!owner.recovery_hash) {
    return res.status(400).json({
      errors: ['No recovery code has been made for this account yet. Use the reset command on the shop computer.'],
    });
  }

  const credentialType = req.body.credentialType === 'password' ? 'password' : 'pin';
  const secret = String(req.body.secret ?? '');
  const problem = validateCredential(credentialType, secret);
  if (problem) return res.status(400).json({ errors: [problem] });

  if (!verifyRecoveryCode(owner, req.body.recoveryCode)) {
    return handleWrongGuess(req, res, owner, 'recovery code');
  }

  const { salt, hash } = createCredentials(secret);
  db.prepare(
    `UPDATE users SET pin_hash = ?, pin_salt = ?, credential_type = ?, must_change_credential = 0,
       failed_attempts = 0, locked_until = NULL WHERE id = ?`
  ).run(hash, salt, credentialType, owner.id);
  destroyUserSessions(owner.id);
  // A recovery code works once: make a fresh one to write down.
  const recoveryCode = issueRecoveryCode(owner.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(owner.id);
  startSession(req, res, updated);
  logActivity(updated, 'password_recovered', { credentialType });
  res.json({ user: publicUser(updated), recoveryCode });
});

router.post('/logout', (req, res) => {
  if (req.user) logActivity(req.user, req.body && req.body.reason === 'idle' ? 'auto_locked' : 'logout', null);
  if (req.sessionToken) destroySession(req.sessionToken);
  clearSessionCookie(res);
  res.status(204).end();
});

module.exports = router;
