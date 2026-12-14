const crypto = require('crypto');
const { db } = require('../db');

const SESSION_COOKIE = 'mamalupos_session';
const SESSION_LIFETIME_MS = 16 * 60 * 60 * 1000; // one working day

function hashPin(pin, salt) {
  return crypto.scryptSync(pin, salt, 64).toString('hex');
}

function createPinCredentials(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: hashPin(pin, salt) };
}

function verifyPin(pin, salt, hash) {
  const candidate = Buffer.from(hashPin(pin, salt), 'hex');
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expiresAt);
  return token;
}

function setSessionCookie(res, token) {
  const maxAge = Math.floor(SESSION_LIFETIME_MS / 1000);
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
}

function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function attachUser(req, res, next) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  req.sessionToken = token || null;
  req.user = null;

  if (token) {
    const row = db
      .prepare(
        `SELECT u.id, u.name, u.role, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token);

    if (row && new Date(row.expires_at) > new Date()) {
      req.user = { id: row.id, name: row.name, role: row.role };
    } else if (row) {
      destroySession(token);
    }
  }

  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}

function requireOwner(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  if (req.user.role !== 'owner') return res.status(403).json({ error: 'Owner access required.' });
  next();
}

module.exports = {
  SESSION_COOKIE,
  createPinCredentials,
  verifyPin,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  destroySession,
  attachUser,
  requireAuth,
  requireOwner,
};
