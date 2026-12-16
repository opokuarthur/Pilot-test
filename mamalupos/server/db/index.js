const fs = require('fs');
const path = require('path');
const { DatabaseSync, backup } = require('node:sqlite');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'data');
const BACKUP_DIR = path.join(ROOT, 'backups');
const DB_PATH = path.join(DATA_DIR, 'mamalupos.db');

for (const dir of [DATA_DIR, BACKUP_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// Add columns that newer versions of the app need to a database made by an older version.
function ensureColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return !exists;
}

// products.location: 'shop' (normal stock) or 'fridge' (cold singles and snacks sold from the fridge).
ensureColumn('products', 'location', "TEXT NOT NULL DEFAULT 'shop'");
// For a fridge item made from a shop pack: which shop product it comes from, and how many are in a pack.
ensureColumn('products', 'source_product_id', 'INTEGER');
ensureColumn('products', 'pack_size', 'REAL');
// sales.channel: 'shop' or 'fridge', so reports can split the two.
ensureColumn('sales', 'channel', "TEXT NOT NULL DEFAULT 'shop'");

// Cash the customer handed over (for working out change on the receipt). Empty if not entered.
ensureColumn('sales', 'cash_given', 'REAL');
// kind = 'sale' for real sales; 'opening_balance' for money a customer already owed before
// the app was used (no items, never counted as revenue).
ensureColumn('sales', 'kind', "TEXT NOT NULL DEFAULT 'sale'");
ensureColumn('sales', 'note', 'TEXT');

// Who recorded each sale ("Served by" on the receipt).
ensureColumn('sales', 'user_id', 'INTEGER');
if (ensureColumn('sales', 'user_name', 'TEXT')) {
  // Sales made before this was saved: take the name from the activity log.
  db.exec(`
    UPDATE sales SET
      user_name = (SELECT a.user_name FROM activity_log a
                   WHERE a.action = 'sale_recorded' AND json_extract(a.details, '$.saleId') = sales.id
                   ORDER BY a.id LIMIT 1),
      user_id = (SELECT a.user_id FROM activity_log a
                 WHERE a.action = 'sale_recorded' AND json_extract(a.details, '$.saleId') = sales.id
                 ORDER BY a.id LIMIT 1)
  `);
}

// Logins: each account uses a PIN or a password (pin_hash/pin_salt hold either).
ensureColumn('users', 'credential_type', "TEXT NOT NULL DEFAULT 'pin'");
ensureColumn('users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'locked_until', 'TEXT');
ensureColumn('users', 'recovery_hash', 'TEXT');
ensureColumn('users', 'recovery_salt', 'TEXT');
ensureColumn('sessions', 'last_seen_at', 'TEXT');
ensureColumn('sessions', 'user_agent', 'TEXT');
if (ensureColumn('users', 'must_change_credential', 'INTEGER NOT NULL DEFAULT 0')) {
  // First start after the security update: old PINs could be as short as 4 digits,
  // so everyone chooses a new PIN or password at their next login.
  db.exec('UPDATE users SET must_change_credential = 1');
  db.exec('DELETE FROM sessions');
}

// While the app runs, new changes are written to mamalupos.db-wal first.
// saveToMainFile() copies them into mamalupos.db and empties the -wal file,
// so mamalupos.db on its own always holds everything once it has run.
function saveToMainFile() {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch (err) {
    console.error('Could not save data into mamalupos.db:', err.message);
  }
}

// Fold in anything left over from a previous run that didn't shut down cleanly.
saveToMainFile();

// Also save every few minutes, in case the computer loses power.
const SAVE_INTERVAL_MS = 5 * 60 * 1000;
setInterval(saveToMainFile, SAVE_INTERVAL_MS).unref();

let closed = false;
function closeDb() {
  if (closed) return;
  closed = true;
  saveToMainFile();
  db.close();
}

const MAX_BACKUPS = 30;

async function backupToday() {
  const stamp = new Date().toISOString().slice(0, 10);
  const dest = path.join(BACKUP_DIR, `mamalupos-${stamp}.db`);
  if (fs.existsSync(dest)) return;

  try {
    await backup(db, dest);
    pruneOldBackups();
  } catch (err) {
    console.error('Backup failed:', err.message);
  }
}

function pruneOldBackups() {
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.db'))
    .sort();
  const excess = files.length - MAX_BACKUPS;
  for (let i = 0; i < excess; i++) {
    fs.unlinkSync(path.join(BACKUP_DIR, files[i]));
  }
}

// A copy made right before "Start Fresh" wipes the data. These are kept in their own
// folder and never pruned, so a reset can always be undone by restoring the copy.
const RESET_BACKUP_DIR = path.join(BACKUP_DIR, 'before-reset');

async function backupBeforeReset() {
  fs.mkdirSync(RESET_BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
  const fileName = `mamalupos-before-reset-${stamp}.db`;
  await backup(db, path.join(RESET_BACKUP_DIR, fileName));
  return `backups/before-reset/${fileName}`;
}

module.exports = { db, backupToday, backupBeforeReset, saveToMainFile, closeDb };
