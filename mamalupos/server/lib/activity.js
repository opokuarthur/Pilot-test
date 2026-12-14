const { db } = require('../db');

function logActivity(user, action, details) {
  db.prepare('INSERT INTO activity_log (user_id, user_name, action, details) VALUES (?, ?, ?, ?)').run(
    user ? user.id : null,
    user ? user.name : 'unknown',
    action,
    details ? JSON.stringify(details) : null
  );
}

module.exports = { logActivity };
