const ICONS = {
  dashboard:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></svg>',
  inventory:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
  sales:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h2l2.4 12.2a2 2 0 002 1.6h8.6a2 2 0 002-1.6L21 7H6"/></svg>',
  fridge:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14"/><path d="M9 5v2M9 13v4"/></svg>',
  expenses:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1.4 1.1-2.2 2.5-2.2s2.5.8 2.5 2c0 1.3-1 1.8-2.5 2.2s-2.5 1-2.5 2.2c0 1.2 1.1 2 2.5 2s2.5-.8 2.5-2.2"/></svg>',
  documents:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5"/><path d="M9 13h6M9 17h6"/></svg>',
  customers:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20a6.5 6.5 0 0113 0"/><circle cx="17.5" cy="9" r="2.6"/><path d="M15.5 13.2A5.4 5.4 0 0121.5 18.4"/></svg>',
  account:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>',
  accounts:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
};

const MODULES = [
  { key: 'dashboard', label: 'Dashboard', href: '/dashboard.html', enabled: true },
  { key: 'inventory', label: 'Inventory', href: '/inventory.html', enabled: true },
  { key: 'sales', label: 'Sales', href: '/sales.html', enabled: true },
  { key: 'fridge', label: 'Fridge', href: '/fridge.html', enabled: true },
  { key: 'expenses', label: 'Expenses', href: '/expenses.html', enabled: true },
  { key: 'documents', label: 'Documents', href: '/documents.html', enabled: true },
  { key: 'customers', label: 'Customers', href: '/customers.html', enabled: true },
  { key: 'accounts', label: 'Accounts', href: '/accounts.html', enabled: true, ownerOnly: true },
  { key: 'account', label: 'My Account', href: '/account.html', enabled: true },
];

function escapeHtmlNav(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function renderSidebar(user) {
  const activePage = document.body.dataset.page;
  const mount = document.getElementById('sidebar');
  if (!mount) return;

  const links = MODULES.filter((m) => !m.ownerOnly || user.role === 'owner')
    .map((m) => {
      if (!m.enabled) {
        return `<span class="nav-link" style="opacity:0.4;cursor:default" title="Coming soon">${ICONS[m.key]}${m.label}</span>`;
      }
      const activeClass = m.key === activePage ? ' active' : '';
      return `<a class="nav-link${activeClass}" href="${m.href}">${ICONS[m.key]}${m.label}</a>`;
    })
    .join('');

  mount.innerHTML = `
    <div class="brand"><span class="brand-mark">M</span>Mamalu Ventures</div>
    <div class="nav-group-label">Operations</div>
    ${links}
    <div class="sidebar-footer">
      <div class="sidebar-user">
        <div class="who">${escapeHtmlNav(user.name)}</div>
        <div class="role">${user.role === 'owner' ? 'Owner' : 'Employee'}</div>
      </div>
      <button type="button" class="btn btn-secondary btn-small" id="logout-btn" style="width:100%; justify-content:center">Log Out</button>
    </div>
  `;

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await api.post('/api/auth/logout').catch(() => {});
    window.location.href = '/login.html';
  });
}

// ---- Auto-lock ------------------------------------------------------------------
// After 10 minutes with nobody using the page, go back to the login screen.
// While someone is using it, tell the server now and then so their login stays open.
const IDLE_LOCK_MS = 10 * 60 * 1000;
const PING_EVERY_MS = 60 * 1000;

function startIdleLock() {
  let lastActivity = Date.now();
  let lastPing = Date.now();
  window.mamaluIdleMs = () => Date.now() - lastActivity;

  const onActivity = () => {
    lastActivity = Date.now();
    if (Date.now() - lastPing > PING_EVERY_MS) {
      lastPing = Date.now();
      api.post('/api/auth/ping').catch(() => {});
    }
  };
  for (const evt of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll']) {
    window.addEventListener(evt, onActivity, { passive: true, capture: true });
  }
  let lastMove = 0;
  window.addEventListener('mousemove', () => {
    if (Date.now() - lastMove > 5000) {
      lastMove = Date.now();
      onActivity();
    }
  }, { passive: true });

  setInterval(async () => {
    if (window.mamaluLocking || Date.now() - lastActivity < IDLE_LOCK_MS) return;
    window.mamaluLocking = true;
    await api.post('/api/auth/logout', { reason: 'idle' }).catch(() => {});
    window.location.href = '/login.html?locked=1';
  }, 15 * 1000);
}

function setupMobileSidebar() {
  const appShell = document.querySelector('.app-shell');
  const sidebar = document.getElementById('sidebar');
  const main = document.querySelector('.main');
  if (!appShell || !sidebar || !main) return;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'btn btn-secondary sidebar-toggle';
  toggle.setAttribute('aria-label', 'Open menu');
  toggle.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg> Menu';
  main.prepend(toggle);

  const scrim = document.createElement('div');
  scrim.className = 'sidebar-scrim';
  scrim.hidden = true;
  appShell.appendChild(scrim);

  function closeSidebar() {
    sidebar.classList.remove('open');
    scrim.hidden = true;
  }

  toggle.addEventListener('click', () => {
    sidebar.classList.add('open');
    scrim.hidden = false;
  });
  scrim.addEventListener('click', closeSidebar);
  sidebar.addEventListener('click', (e) => {
    if (e.target.closest('a.nav-link')) closeSidebar();
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await getCurrentUser();
  if (!user) {
    window.location.href = '/login.html';
    return;
  }
  if (user.mustChange && window.location.pathname !== '/account.html') {
    window.location.href = '/account.html?required=1';
    return;
  }
  window.currentUser = user;
  renderSidebar(user);
  setupMobileSidebar();
  startIdleLock();
});
