// "My Account": things every logged-in person can do for their own login.
const express = require('express');
const { db } = require('../db');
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

module.exports = router;
