const path = require('path');
const express = require('express');
const { backupToday, closeDb } = require('./db');
const { attachUser, requireAuth, requireOwner } = require('./lib/auth');
const authRouter = require('./routes/auth');
const accountsRouter = require('./routes/accounts');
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

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(attachUser);

app.use('/api/auth', authRouter);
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

const server = app.listen(PORT, () => {
  console.log(`Mamalu POS running at http://localhost:${PORT}`);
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
