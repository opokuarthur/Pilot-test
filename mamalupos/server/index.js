const path = require('path');
const express = require('express');
const { backupToday, closeDb } = require('./db');
const { attachUser, requireLogin, requireAuth, requireOwner, cleanupSessions } = require('./lib/auth');
const authRouter = require('./routes/auth');
const accountsRouter = require('./routes/accounts');
const accountRouter = require('./routes/account');
const activityLogRouter = require('./routes/activity-log');
const inventoryRouter = require('./routes/inventory');
const salesRouter = require('./routes/sales');
const dashboardRouter = require('./routes/dashboard');
const expensesRouter = require('./routes/expenses');
const dailySummaryRouter = require('./routes/daily-summary');
const invoicesRouter = require('./routes/invoices');
const reportsRouter = require('./routes/reports');
const customersRouter = require('./routes/customers');
const fridgeRouter = require('./routes/fridge');

const app = express();
const PORT = process.env.PORT || 3000;
// Only accept connections from this computer. Other devices (like a phone) reach the app
// through Tailscale ("tailscale serve --bg 3000"), which forwards to this address.
// Set HOST=0.0.0.0 to allow every device on the local network instead (not recommended).
const HOST = process.env.HOST || '127.0.0.1';

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(attachUser);

app.use('/api/auth', authRouter);
app.use('/api/account', requireLogin, accountRouter);
app.use('/api/accounts', requireOwner, accountsRouter);
app.use('/api/activity-log', requireOwner, activityLogRouter);

app.use('/api/inventory', requireAuth, inventoryRouter);
app.use('/api/sales', requireAuth, salesRouter);
app.use('/api/dashboard', requireAuth, dashboardRouter);
app.use('/api/expenses', requireAuth, expensesRouter);
app.use('/api/daily-summary', requireOwner, dailySummaryRouter);
app.use('/api/invoices', requireAuth, invoicesRouter);
app.use('/api/reports', requireOwner, reportsRouter);
app.use('/api/customers', requireAuth, customersRouter);
app.use('/api/fridge', requireAuth, fridgeRouter);

backupToday();
cleanupSessions();
setInterval(cleanupSessions, 15 * 60 * 1000).unref();

const server = app.listen(PORT, HOST, () => {
  console.log(`Mamalu POS running at http://localhost:${PORT}`);
});

// Started twice? The first copy is still running (maybe an older version), so say so plainly.
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log('\n==============================================================');
    console.log('  Mamalu POS is ALREADY RUNNING in another window.');
    console.log('  The browser is showing that one, which may be an older version.');
    console.log('');
    console.log('  To use the newest version: close ALL the black Mamalu POS');
    console.log('  windows (or restart the computer), then start it again once.');
    console.log('==============================================================\n');
    closeDb();
    process.exit(1);
  }
  throw err;
});

// Save all data into data/mamalupos.db before the app stops.
// SIGINT = Ctrl+C, SIGHUP = closing the command window on Windows,
// SIGBREAK = Ctrl+Break on Windows, SIGTERM = asked to stop by the system.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nStopping Mamalu POS (${signal})... saving data.`);
  server.close();
  closeDb();
  console.log('Data saved. You can close this window.');
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => shutdown(signal));
}
