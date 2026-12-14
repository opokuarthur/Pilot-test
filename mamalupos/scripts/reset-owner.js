// Emergency reset for the owner's login, for when both the PIN/password and the
// recovery code are lost. It only works on the shop computer itself:
//
//   npm run reset-owner
//
// It sets a temporary password, prints it once, and logs the owner out everywhere.
// The owner must choose a new PIN or password right after logging in with it.
const crypto = require('crypto');
const { db, closeDb } = require('../server/db');
const { createCredentials, destroyUserSessions } = require('../server/lib/auth');
const { logActivity } = require('../server/lib/activity');

const owner = db.prepare("SELECT * FROM users WHERE role = 'owner' ORDER BY id LIMIT 1").get();
if (!owner) {
  console.log('There is no owner account yet. Start the app and set one up.');
  closeDb();
  process.exit(1);
}

const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
const temporary = [...crypto.randomBytes(10)].map((b) => alphabet[b % alphabet.length]).join('');
const { salt, hash } = createCredentials(temporary);
db.prepare(
  `UPDATE users SET pin_hash = ?, pin_salt = ?, credential_type = 'password', must_change_credential = 1,
     failed_attempts = 0, locked_until = NULL WHERE id = ?`
).run(hash, salt, owner.id);
destroyUserSessions(owner.id);
logActivity({ id: owner.id, name: owner.name }, 'owner_reset_from_computer', null);
closeDb();

console.log('');
console.log(`Owner login for "${owner.name}" has been reset.`);
console.log('');
console.log(`  Temporary password:  ${temporary}`);
console.log('');
console.log('Log in with it, then choose a new PIN or password straight away.');
