function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const setupCard = document.getElementById('setup-card');
const pickerCard = document.getElementById('picker-card');
const pinCard = document.getElementById('pin-card');
const userGrid = document.getElementById('user-grid');
const pinHeading = document.getElementById('pin-heading');
const pinInput = document.getElementById('pin-input');
const pinError = document.getElementById('pin-error');
const keypad = document.getElementById('keypad');

let selectedUser = null;

function buildKeypad() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Back'];
  keypad.innerHTML = keys
    .map((k) => `<button type="button" class="btn btn-secondary" data-key="${k}">${k === 'Back' ? '⌫' : k}</button>`)
    .join('');
}

keypad?.addEventListener('click', (e) => {
  const key = e.target.dataset.key;
  if (!key) return;
  if (key === 'Clear') {
    pinInput.value = '';
  } else if (key === 'Back') {
    pinInput.value = pinInput.value.slice(0, -1);
  } else if (pinInput.value.length < 6) {
    pinInput.value += key;
  }
});

async function showUserPicker() {
  const users = await api.get('/api/auth/users');
  if (users.length === 0) {
    setupCard.hidden = false;
    return;
  }

  pickerCard.hidden = false;
  userGrid.innerHTML = users
    .map(
      (u) => `<div class="user-tile" data-id="${u.id}" data-name="${escapeHtml(u.name)}">
        ${escapeHtml(u.name)}<span class="role">${u.role === 'owner' ? 'Owner' : 'Employee'}</span>
      </div>`
    )
    .join('');
}

userGrid.addEventListener('click', (e) => {
  const tile = e.target.closest('.user-tile');
  if (!tile) return;
  selectedUser = { id: Number(tile.dataset.id), name: tile.dataset.name };
  pickerCard.hidden = true;
  pinCard.hidden = false;
  pinHeading.textContent = `Enter PIN for ${selectedUser.name}`;
  pinInput.value = '';
  pinInput.focus();
});

document.getElementById('pin-back').addEventListener('click', () => {
  pinCard.hidden = true;
  pickerCard.hidden = false;
  selectedUser = null;
});

async function submitLogin() {
  pinError.hidden = true;
  const submitBtn = document.getElementById('pin-submit');
  setButtonLoading(submitBtn, true);
  try {
    await api.post('/api/auth/login', { userId: selectedUser.id, pin: pinInput.value });
    window.location.href = '/dashboard.html';
  } catch (err) {
    pinError.textContent = err.message;
    pinError.hidden = false;
    pinInput.value = '';
    setButtonLoading(submitBtn, false);
  }
}

document.getElementById('pin-submit').addEventListener('click', submitLogin);
pinInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitLogin();
});

document.getElementById('setup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const setupError = document.getElementById('setup-error');
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setupError.hidden = true;
  setButtonLoading(submitBtn, true);

  try {
    await api.post('/api/auth/setup-owner', {
      name: document.getElementById('setup-name').value,
      pin: document.getElementById('setup-pin').value,
    });
    window.location.href = '/dashboard.html';
  } catch (err) {
    setupError.textContent = err.message;
    setupError.hidden = false;
    setButtonLoading(submitBtn, false);
  }
});

buildKeypad();

(async function init() {
  try {
    const me = await api.get('/api/auth/me');
    if (me && me.id) {
      window.location.href = '/dashboard.html';
      return;
    }
  } catch (err) {
    // not logged in; fall through to show the picker/setup form
  }
  try {
    await showUserPicker();
  } catch (err) {
    pinError.textContent = err.message;
    pinError.hidden = false;
  }
})();
