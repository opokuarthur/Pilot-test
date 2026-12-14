const crypto = require('crypto');
const { db } = require('../db');

const SESSION_COOKIE = 'mamalupos_session';

// How long a login lasts at most, and how long it survives without use.
const EMPLOYEE_SESSION_MS = 16 * 60 * 60 * 1000; // one working day
const OWNER_SESSION_MS = 4 * 60 * 60 * 1000;
const IDLE_LIMIT_MS = 10 * 60 * 1000;
// Only write "last seen" to the database this often, not on every request.
const LAST_SEEN_WRITE_MS = 30 * 1000;

// Wrong-guess limits: every 5 wrong tries in a row locks the account,
// 1 minute the first time, doubling each time after, up to 15 minutes.
const MAX_ATTEMPTS = 5;
const FIRST_LOCK_MS = 60 * 1000;
const MAX_LOCK_MS = 15 * 60 * 1000;

const PIN_PATTERN = /^\d{6,12}$/;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 200;
const CREDENTIAL_TYPES = ['pin', 'password'];

// ---- Hashing ------------------------------------------------------------------

function hashSecret(secret, salt) {
  return crypto.scryptSync(String(secret), salt, 64).toString('hex');
}

function createCredentials(secret) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: hashSecret(secret, salt) };
}

function verifySecret(secret, salt, hash) {
  if (!salt || !hash) return false;
  const candidate = Buffer.from(hashSecret(secret, salt), 'hex');
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

// Kept for older callers.
const createPinCredentials = createCredentials;
const verifyPin = verifySecret;

/** Returns an error message, or null when the PIN/password is acceptable. */
function validateCredential(type, secret) {
  if (!CREDENTIAL_TYPES.includes(type)) return 'Choose PIN or password.';
  const value = typeof secret === 'string' ? secret : '';
  if (type === 'pin') {
    return PIN_PATTERN.test(value) ? null : 'PIN must be 6 to 12 digits.';
  }
  const length = [...value].length;
  if (length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (length > PASSWORD_MAX_LENGTH) return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`;
  return null;
}

function credentialLabel(type) {
  return type === 'password' ? 'password' : 'PIN';
}

// ---- Owner recovery code ---------------------------------------------------------

// No 0/O, 1/I/L, so it's easy to read off paper.
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Makes a new recovery code for the user, stores its hash, and returns the code (shown once). */
function issueRecoveryCode(userId) {
  let raw = '';
  const bytes = crypto.randomBytes(16);
  for (const b of bytes) raw += RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length];
  const code = raw.match(/.{4}/g).join('-');
  const { salt, hash } = createCredentials(normalizeRecoveryCode(code));
  db.prepare('UPDATE users SET recovery_hash = ?, recovery_salt = ? WHERE id = ?').run(hash, salt, userId);
  return code;
}

function verifyRecoveryCode(user, code) {
  return verifySecret(normalizeRecoveryCode(code), user.recovery_salt, user.recovery_hash);
}

// ---- Wrong-guess lockout ------------------------------------------------------------

/** Milliseconds left on the account's lock, or 0. */
function lockRemainingMs(user) {
  if (!user.locked_until) return 0;
  return Math.max(0, new Date(user.locked_until).getTime() - Date.now());
}

function describeWait(ms) {
  const minutes = Math.ceil(ms / 60000);
  return minutes <= 1 ? 'a minute' : `${minutes} minutes`;
}

/** Records a wrong guess. Returns { attempts, lockedMs } (lockedMs is 0 unless this guess locked it). */
function recordFailedAttempt(user) {
  const attempts = (user.failed_attempts || 0) + 1;
  let lockedMs = 0;
  let lockedUntil = null;
  if (attempts % MAX_ATTEMPTS === 0) {
    const round = attempts / MAX_ATTEMPTS; // 1st lock, 2nd lock, ...
    lockedMs = Math.min(FIRST_LOCK_MS * 2 ** (round - 1), MAX_LOCK_MS);
    lockedUntil = new Date(Date.now() + lockedMs).toISOString();
  }
  db.prepare('UPDATE users SET failed_attempts = ?, locked_until = COALESCE(?, locked_until) WHERE id = ?').run(
    attempts, lockedUntil, user.id
  );
  return { attempts, lockedMs };
}

function clearFailedAttempts(userId) {
  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(userId);
}

function triesLeftBeforeLock(attempts) {
  return MAX_ATTEMPTS - (attempts % MAX_ATTEMPTS);
}

// ---- Sessions -----------------------------------------------------------------------

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    try {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      // ignore a malformed cookie
    }
  }
  return out;
}

function sessionLifetimeMs(role) {
  return role === 'owner' ? OWNER_SESSION_MS : EMPLOYEE_SESSION_MS;
}

function createSession(userId, { role = 'employee', userAgent = null } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionLifetimeMs(role)).toISOString();
  db.prepare(
    'INSERT INTO sessions (token, user_id, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?)'
  ).run(token, userId, expiresAt, now.toISOString(), userAgent ? String(userAgent).slice(0, 300) : null);
  return token;
}

function setSessionCookie(res, token, role = 'employee') {
  const maxAge = Math.floor(sessionLifetimeMs(role) / 1000);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
}

function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

/** Logs a user out everywhere, optionally keeping one session (the one making the request). */
function destroyUserSessions(userId, { exceptToken = null } = {}) {
  if (exceptToken) {
    return db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, exceptToken).changes;
  }
  return db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId).changes;
}

function isSessionAlive(row, now = Date.now()) {
  if (new Date(row.expires_at).getTime() <= now) return false;
  const lastSeen = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
  return now - lastSeen <= IDLE_LIMIT_MS;
}

/** Removes logins that have expired or gone idle. */
function cleanupSessions() {
  const now = Date.now();
  const rows = db.prepare('SELECT token, expires_at, last_seen_at FROM sessions').all();
  const remove = db.prepare('DELETE FROM sessions WHERE token = ?');
  for (const row of rows) {
    if (!isSessionAlive(row, now)) remove.run(row.token);
  }
}

function attachUser(req, res, next) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  req.sessionToken = token || null;
  req.user = null;

  if (token) {
    const row = db
      .prepare(
        `SELECT u.id, u.name, u.role, u.credential_type, u.must_change_credential,
                s.expires_at, s.last_seen_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token);

    if (row && isSessionAlive(row)) {
      req.user = {
        id: row.id,
        name: row.name,
        role: row.role,
        credentialType: row.credential_type,
        mustChange: !!row.must_change_credential,
      };
      // Background refreshes (like the dashboard's) must not keep an unattended screen unlocked.
      const isBackground = req.get('X-Background') === '1';
      const lastSeen = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
      if (!isBackground && Date.now() - lastSeen > LAST_SEEN_WRITE_MS) {
        db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token = ?').run(new Date().toISOString(), token);
      }
    } else if (row) {
      destroySession(token);
    }
  }

  next();
}

const MUST_CHANGE_RESPONSE = {
  error: 'Choose your own PIN or password first.',
  mustChange: true,
};

/** Logged in, even if they still have to choose a new PIN/password. */
function requireLogin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  if (req.user.mustChange) return res.status(403).json(MUST_CHANGE_RESPONSE);
  next();
}

function requireOwner(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  if (req.user.mustChange) return res.status(403).json(MUST_CHANGE_RESPONSE);
  if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner access required.' });
  next();
}

module.exports = {
  SESSION_COOKIE,
  IDLE_LIMIT_MS,
  CREDENTIAL_TYPES,
  createCredentials,
  verifySecret,
  createPinCredentials,
  verifyPin,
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
  cleanupSessions,
  attachUser,
  requireLogin,
  requireAuth,
  requireOwner,
};
