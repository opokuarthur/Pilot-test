function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function formatWhen(value) {
  if (!value) return '–';
  // sessions store either "YYYY-MM-DD HH:MM:SS" (UTC) or an ISO time
  const iso = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  return new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const required = new URLSearchParams(window.location.search).has('required');
let account = null;

const choice = setupCredentialChoice({
  group: document.getElementById('type-choice'),
  secret: document.getElementById('new-secret'),
  confirm: document.getElementById('confirm-secret'),
  secretLabel: document.getElementById('new-label'),
  confirmLabel: document.getElementById('confirm-label'),
  words: {
    pin: 'New PIN (6 to 12 digits)',
    password: 'New password (at least 8 characters)',
    confirmPin: 'Type the new PIN again',
    confirmPassword: 'Type the new password again',
  },
});

function currentWord() {
  return account && account.credentialType === 'password' ? 'password' : 'PIN';
}

function render() {
  const word = currentWord();
  const mustChange = account.mustChange;
  document.getElementById('required-banner').hidden = !mustChange;
  document.getElementById('required-reason').textContent = account.role === 'owner'
    ? ' The app has new security rules: PINs are now 6 to 12 digits, or you can use a password of 8 or more characters.'
    : ' Your current one was set for you, so only you should know your new one.';
  document.getElementById('change-title').textContent = mustChange
    ? 'Choose your own PIN or password'
    : 'Change your PIN or password';
  document.getElementById('current-label').textContent = mustChange
    ? `The ${word} you just logged in with`
    : `Current ${word}`;
  const currentInput = document.getElementById('current-secret');
  if (word === 'PIN') currentInput.setAttribute('inputmode', 'numeric');
  else currentInput.removeAttribute('inputmode');

  const isOwner = account.role === 'owner';
  document.getElementById('recovery-card').hidden = !isOwner || mustChange;
  document.getElementById('recovery-current-label').textContent = `Current ${word}`;
  document.getElementById('recovery-status').textContent = account.hasRecoveryCode
    ? 'You have a recovery code. If you lost it, or someone else may have seen it, make a new one.'
    : "You don't have a recovery code yet. Make one so you can get back in if you forget your login.";
  document.getElementById('devices-card').hidden = mustChange;
  document.getElementById('reset-card').hidden = !isOwner || mustChange;
  document.getElementById('reset-current-label').textContent = `Current ${word}`;
  if (!mustChange) choice.set(account.credentialType);
}

async function loadAccount() {
  account = await api.get('/api/account');
  render();
}

async function loadDevices() {
  const sessions = await api.get('/api/account/sessions');
  document.getElementById('device-rows').innerHTML = sessions
    .map(
      (s) => `
        <tr>
          <td>${escapeHtml(s.device)}</td>
          <td>${formatWhen(s.loggedInAt)}</td>
          <td>${formatWhen(s.lastSeenAt)}</td>
          <td>${s.current ? '<span class="tag tag-success">This device</span>' : ''}</td>
        </tr>`
    )
    .join('');
  document.getElementById('logout-others').disabled = sessions.filter((s) => !s.current).length === 0;
}

// ---- Change PIN/password -----------------------------------------------------------
document.getElementById('change-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('change-error');
  errorEl.hidden = true;
  const current = document.getElementById('current-secret').value;
  const problem = !current ? `Enter your current ${currentWord()}.` : choice.problem();
  if (problem) {
    errorEl.textContent = problem;
    errorEl.hidden = false;
    return;
  }
  const btn = document.getElementById('change-submit');
  setButtonLoading(btn, true);
  try {
    const result = await api.post('/api/account/credential', {
      currentSecret: current,
      credentialType: choice.type,
      secret: document.getElementById('new-secret').value,
    });
    const wasRequired = account.mustChange;
    e.target.reset();
    await loadAccount();
    if (result.recoveryCode) {
      showRecoveryCode(result.recoveryCode, wasRequired || required);
    } else if (wasRequired || required) {
      window.location.href = '/dashboard.html';
    } else {
      showToast(`${result.credentialType === 'password' ? 'Password' : 'PIN'} changed.` +
        (result.otherDevicesLoggedOut ? ' Your other devices were logged out.' : ''));
      await loadDevices();
    }
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- Recovery code ----------------------------------------------------------------------
let goToDashboardAfterCode = false;

function showRecoveryCode(code, thenDashboard) {
  goToDashboardAfterCode = thenDashboard;
  document.getElementById('code-value').textContent = code;
  document.getElementById('code-confirm').checked = false;
  document.getElementById('code-continue').disabled = true;
  document.getElementById('code-card').hidden = false;
  document.getElementById('change-card').hidden = true;
  document.getElementById('recovery-card').hidden = true;
  document.getElementById('devices-card').hidden = true;
  document.getElementById('reset-card').hidden = true;
  document.getElementById('required-banner').hidden = true;
  window.scrollTo({ top: 0 });
}

document.getElementById('code-confirm').addEventListener('change', (e) => {
  document.getElementById('code-continue').disabled = !e.target.checked;
});

document.getElementById('code-continue').addEventListener('click', async () => {
  if (goToDashboardAfterCode) {
    window.location.href = '/dashboard.html';
    return;
  }
  document.getElementById('code-card').hidden = true;
  document.getElementById('change-card').hidden = false;
  render();
  await Promise.all([loadDevices(), loadDataCounts()]);
});

document.getElementById('recovery-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('recovery-error');
  errorEl.hidden = true;
  const current = document.getElementById('recovery-current').value;
  if (!current) {
    errorEl.textContent = `Enter your current ${currentWord()}.`;
    errorEl.hidden = false;
    return;
  }
  const btn = document.getElementById('recovery-submit');
  setButtonLoading(btn, true);
  try {
    const result = await api.post('/api/account/recovery-code', { currentSecret: current });
    e.target.reset();
    await loadAccount();
    showRecoveryCode(result.recoveryCode, false);
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- Devices ------------------------------------------------------------------------------
document.getElementById('logout-others').addEventListener('click', async () => {
  const ok = await confirmDialog({
    title: 'Log out other devices',
    message: 'Log out everywhere except this device? Anyone using your account on another phone or computer will have to log in again.',
    confirmLabel: 'Log Out Others',
  });
  if (!ok) return;
  try {
    const result = await api.post('/api/account/sessions/logout-others');
    showToast(`Logged out ${result.loggedOut} other device${result.loggedOut === 1 ? '' : 's'}.`);
    await loadDevices();
  } catch (err) {
    showToast(err.message, true);
  }
});

// ---- Start fresh (owner) -------------------------------------------------------------
let dataCounts = null;

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function renderResetLists() {
  if (!dataCounts) return;
  const c = dataCounts;
  document.getElementById('reset-counts').innerHTML = [
    plural(c.products, 'product', 'products') + ' and their stock',
    plural(c.fridgeItems, 'fridge item', 'fridge items'),
    plural(c.sales, 'sale', 'sales') + ' (and credit owed)',
    plural(c.expenses, 'expense', 'expenses'),
    plural(c.customers, 'customer', 'customers'),
    plural(c.invoices, 'invoice', 'invoices'),
    'Day closings and the activity log',
  ].map((t) => `<li>${escapeHtml(t)}</li>`).join('');

  const removeEmployees = document.getElementById('reset-employees').checked;
  const kept = ['Your own login, PIN/password and recovery code'];
  if (c.employees > 0 && !removeEmployees) kept.push(plural(c.employees, 'employee account', 'employee accounts'));
  kept.push('Earlier daily backups');
  document.getElementById('reset-kept').innerHTML = kept.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  document.getElementById('reset-employees-row').hidden = c.employees === 0;
}

async function loadDataCounts() {
  if (account.role !== 'owner' || account.mustChange) return;
  dataCounts = await api.get('/api/account/data-counts');
  renderResetLists();
}

document.getElementById('reset-employees').addEventListener('change', renderResetLists);

document.getElementById('reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('reset-error');
  errorEl.hidden = true;
  const current = document.getElementById('reset-current').value;
  const word = document.getElementById('reset-word').value.trim().toUpperCase();
  let problem = null;
  if (!current) problem = `Enter your current ${currentWord()}.`;
  else if (word !== 'RESET') problem = 'Type RESET in the box to confirm.';
  if (problem) {
    errorEl.textContent = problem;
    errorEl.hidden = false;
    return;
  }
  const removeEmployees = document.getElementById('reset-employees').checked;
  const ok = await confirmDialog({
    title: 'Delete all data?',
    message: `This deletes every product, sale, expense, customer, invoice and fridge item${removeEmployees ? ', and all employee accounts' : ''}. The app will be empty. A copy is saved on this computer first.`,
    confirmLabel: 'Delete Everything',
    danger: true,
  });
  if (!ok) return;

  const btn = document.getElementById('reset-submit');
  setButtonLoading(btn, true);
  try {
    const result = await api.post('/api/account/reset-data', {
      currentSecret: current,
      confirmWord: word,
      removeEmployees,
    });
    e.target.reset();
    document.getElementById('reset-file').textContent = result.backupFile;
    for (const id of ['change-card', 'recovery-card', 'devices-card', 'reset-card']) {
      document.getElementById(id).hidden = true;
    }
    document.getElementById('reset-done-card').hidden = false;
    window.scrollTo({ top: 0 });
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    setButtonLoading(btn, false);
  }
});

(async function init() {
  try {
    await loadAccount();
    if (!account.mustChange) await Promise.all([loadDevices(), loadDataCounts()]);
    document.getElementById('current-secret').focus();
  } catch (err) {
    showToast(err.message, true);
  }
})();
