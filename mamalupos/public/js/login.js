function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const cards = ['setup-card', 'picker-card', 'secret-card', 'recover-card', 'code-card'].map((id) => document.getElementById(id));
function showCard(id) {
  for (const card of cards) card.hidden = card.id !== id;
}

const notice = document.getElementById('notice');
const userGrid = document.getElementById('user-grid');
const secretInput = document.getElementById('secret-input');
const secretError = document.getElementById('secret-error');
const keypad = document.getElementById('keypad');
const forgotLink = document.getElementById('forgot-link');

let users = [];
let selectedUser = null;
let afterCode = '/dashboard.html';

// ---- Messages from other pages -------------------------------------------------
const params = new URLSearchParams(window.location.search);
if (params.has('locked')) {
  notice.textContent = 'The screen locked after 10 minutes without use. Log in again to continue.';
  notice.hidden = false;
} else if (params.has('expired')) {
  notice.textContent = 'Your login ended. Please log in again.';
  notice.hidden = false;
}

// ---- Keypad (PIN accounts) -----------------------------------------------------------
function buildKeypad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Back'];
  keypad.innerHTML = keys
    .map((k) => {
      const label = k === 'Back' ? '⌫' : k;
      const aria = k === 'Back' ? ' aria-label="Delete last digit"' : k === 'Clear' ? ' aria-label="Clear PIN"' : '';
      return `<button type="button" class="btn btn-secondary" data-key="${k}"${aria}>${label}</button>`;
    })
    .join('');
}

keypad.addEventListener('click', (e) => {
  const key = e.target.closest('[data-key]')?.dataset.key;
  if (!key) return;
  if (key === 'Clear') secretInput.value = '';
  else if (key === 'Back') secretInput.value = secretInput.value.slice(0, -1);
  else if (secretInput.value.length < 12) secretInput.value += key;
  secretInput.focus();
});

// ---- Picking who's logging in --------------------------------------------------------
async function showUserPicker() {
  users = await api.get('/api/auth/users');
  if (users.length === 0) {
    showCard('setup-card');
    return;
  }
  userGrid.innerHTML = users
    .map(
      (u) => `<button type="button" class="user-tile" data-id="${u.id}">
        ${escapeHtml(u.name)}<span class="role">${u.role === 'owner' ? 'Owner' : 'Employee'}</span>
      </button>`
    )
    .join('');
  showCard('picker-card');
}

userGrid.addEventListener('click', (e) => {
  const tile = e.target.closest('.user-tile');
  if (!tile) return;
  selectedUser = users.find((u) => u.id === Number(tile.dataset.id));
  openSecretCard();
});

function openSecretCard() {
  const isPin = selectedUser.credentialType !== 'password';
  document.getElementById('secret-heading').textContent = `Enter ${isPin ? 'PIN' : 'password'} for ${selectedUser.name}`;
  document.getElementById('secret-label').textContent = isPin ? 'PIN' : 'Password';
  secretInput.value = '';
  secretInput.classList.toggle('pin-display', isPin);
  secretInput.maxLength = isPin ? 12 : 200;
  if (isPin) secretInput.setAttribute('inputmode', 'numeric');
  else secretInput.removeAttribute('inputmode');
  secretInput.placeholder = isPin ? '' : 'Password';
  keypad.hidden = !isPin;
  forgotLink.hidden = selectedUser.role !== 'owner';
  secretError.hidden = true;
  showCard('secret-card');
  secretInput.focus();
}

document.getElementById('secret-back').addEventListener('click', () => {
  selectedUser = null;
  showCard('picker-card');
});

document.getElementById('secret-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  secretError.hidden = true;
  if (!secretInput.value) {
    secretError.textContent = `Enter your ${selectedUser.credentialType === 'password' ? 'password' : 'PIN'}.`;
    secretError.hidden = false;
    return;
  }
  const submitBtn = document.getElementById('secret-submit');
  setButtonLoading(submitBtn, true);
  try {
    const user = await api.post('/api/auth/login', { userId: selectedUser.id, secret: secretInput.value });
    window.location.href = user.mustChange ? '/account.html?required=1' : '/dashboard.html';
  } catch (err) {
    secretError.textContent = err.message;
    secretError.hidden = false;
    secretInput.value = '';
    secretInput.focus();
    setButtonLoading(submitBtn, false);
  }
});

// ---- Owner recovery --------------------------------------------------------------------
const recoverChoice = setupCredentialChoice({
  group: document.querySelector('[data-choice-for="recover"]'),
  secret: document.getElementById('recover-secret'),
  confirm: document.getElementById('recover-confirm'),
  secretLabel: document.getElementById('recover-secret-label'),
  confirmLabel: document.getElementById('recover-confirm-label'),
  words: {
    pin: 'New PIN (6 to 12 digits)',
    password: 'New password (at least 8 characters)',
    confirmPin: 'Type the new PIN again',
    confirmPassword: 'Type the new password again',
  },
});

forgotLink.addEventListener('click', () => {
  document.getElementById('recover-error').hidden = true;
  document.getElementById('recover-code').value = '';
  recoverChoice.set('pin');
  showCard('recover-card');
  document.getElementById('recover-code').focus();
});

document.getElementById('recover-back').addEventListener('click', openSecretCard);

document.getElementById('recover-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = document.getElementById('recover-error');
  errorEl.hidden = true;
  const code = document.getElementById('recover-code').value.trim();
  const problem = !code ? 'Enter your recovery code.' : recoverChoice.problem();
  if (problem) {
    errorEl.textContent = problem;
    errorEl.hidden = false;
    return;
  }
  const btn = e.target.querySelector('button[type="submit"]');
  setButtonLoading(btn, true);
  try {
    const result = await api.post('/api/auth/recover', {
      userId: selectedUser.id,
      recoveryCode: code,
      credentialType: recoverChoice.type,
      secret: document.getElementById('recover-secret').value,
    });
    showRecoveryCode(result.recoveryCode, '/dashboard.html');
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
    setButtonLoading(btn, false);
  }
});

// ---- First-run setup ----------------------------------------------------------------------
const setupChoice = setupCredentialChoice({
  group: document.querySelector('[data-choice-for="setup"]'),
  secret: document.getElementById('setup-secret'),
  confirm: document.getElementById('setup-confirm'),
  secretLabel: document.getElementById('setup-secret-label'),
  confirmLabel: document.getElementById('setup-confirm-label'),
});

document.getElementById('setup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const setupError = document.getElementById('setup-error');
  setupError.hidden = true;
  const name = document.getElementById('setup-name').value.trim();
  const problem = !name ? 'Enter your name.' : setupChoice.problem();
  if (problem) {
    setupError.textContent = problem;
    setupError.hidden = false;
    return;
  }
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setButtonLoading(submitBtn, true);
  try {
    const result = await api.post('/api/auth/setup-owner', {
      name,
      credentialType: setupChoice.type,
      secret: document.getElementById('setup-secret').value,
    });
    showRecoveryCode(result.recoveryCode, '/dashboard.html');
  } catch (err) {
    setupError.textContent = err.message;
    setupError.hidden = false;
    setButtonLoading(submitBtn, false);
  }
});

// ---- Showing a recovery code once ----------------------------------------------------------
function showRecoveryCode(code, next) {
  afterCode = next;
  notice.hidden = true;
  document.getElementById('code-value').textContent = code;
  document.getElementById('code-confirm').checked = false;
  document.getElementById('code-continue').disabled = true;
  showCard('code-card');
}

document.getElementById('code-confirm').addEventListener('change', (e) => {
  document.getElementById('code-continue').disabled = !e.target.checked;
});
document.getElementById('code-continue').addEventListener('click', () => {
  window.location.href = afterCode;
});

buildKeypad();

(async function init() {
  try {
    const me = await api.get('/api/auth/me');
    if (me && me.id) {
      window.location.href = me.mustChange ? '/account.html?required=1' : '/dashboard.html';
      return;
    }
  } catch (err) {
    // not logged in; show the picker/setup form
  }
  try {
    await showUserPicker();
  } catch (err) {
    notice.textContent = err.message;
    notice.hidden = false;
  }
})();
