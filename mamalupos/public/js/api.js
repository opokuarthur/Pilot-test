const api = {
  async request(method, url, body, { background = false } = {}) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    // Background refreshes don't count as someone using the app (so idle screens still lock).
    if (background) headers['X-Background'] = '1';
    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (res.status === 204) return null;

    const data = await res.json().catch(() => null);
    const onLoginPage = window.location.pathname === '/login.html';
    // Login ended (idle, expired, or logged out elsewhere): back to the login screen.
    if (res.status === 401 && !onLoginPage && !url.startsWith('/api/auth/')) {
      if (!window.mamaluLocking) {
        window.mamaluLocking = true;
        // Nobody has touched the page for a while: it's the idle lock, say so.
        const idle = typeof window.mamaluIdleMs === 'function' && window.mamaluIdleMs() > 9 * 60 * 1000;
        window.location.href = idle ? '/login.html?locked=1' : '/login.html?expired=1';
      }
      return new Promise(() => {});
    }
    // Still has to choose their own PIN/password.
    if (res.status === 403 && data && data.mustChange && window.location.pathname !== '/account.html') {
      window.location.href = '/account.html?required=1';
      return new Promise(() => {});
    }
    if (!res.ok) {
      const message = data && (data.errors ? data.errors.join(' ') : data.error);
      throw new Error(message || `Request failed (${res.status})`);
    }
    return data;
  },
  get(url) {
    return this.request('GET', url);
  },
  getBackground(url) {
    return this.request('GET', url, undefined, { background: true });
  },
  post(url, body) {
    return this.request('POST', url, body);
  },
  put(url, body) {
    return this.request('PUT', url, body);
  },
  delete(url) {
    return this.request('DELETE', url);
  },
};

function showToast(message, isError = false) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

let _currentUserPromise = null;
function getCurrentUser() {
  if (!_currentUserPromise) {
    _currentUserPromise = api.get('/api/auth/me').catch(() => null);
  }
  return _currentUserPromise;
}

function formatMoney(amount) {
  const n = Number(amount) || 0;
  return '¢' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const EMPTY_STATE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M4 8l8-4 8 4-8 4-8-4z"/><path d="M4 8v8l8 4 8-4V8"/><path d="M12 12v8"/></svg>';

function renderEmptyState({ title, message, icon = EMPTY_STATE_ICON }) {
  return `
    <div class="empty-icon">${icon}</div>
    <div class="empty-title">${title}</div>
    <div>${message}</div>
  `;
}

function skeletonRows(columnCount, rowCount = 3) {
  const cells = Array.from({ length: columnCount }, () => '<td><div class="skeleton-bar"></div></td>').join('');
  return Array.from({ length: rowCount }, () => `<tr class="skeleton-row">${cells}</tr>`).join('');
}

function setButtonLoading(btn, isLoading) {
  if (!btn) return;
  btn.classList.toggle('is-loading', isLoading);
  btn.disabled = isLoading;
}
