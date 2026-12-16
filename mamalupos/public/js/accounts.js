let employees = [];
let editingId = null;

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const FIELD_LABELS = {
  name: 'name',
  unit: 'unit',
  category: 'category',
  costPrice: 'cost',
  sellingPrice: 'price',
  quantity: 'count',
  packSize: 'items per pack',
};
const MONEY_FIELDS = ['costPrice', 'sellingPrice'];

function describeChanges(changes) {
  if (!changes) return '';
  const parts = Object.entries(changes).map(([field, { from, to }]) => {
    const fmt = (v) => (v === null || v === undefined || v === '' ? '–' : MONEY_FIELDS.includes(field) ? formatMoney(v) : escapeHtml(v));
    return `${FIELD_LABELS[field] || escapeHtml(field)} ${fmt(from)} → ${fmt(to)}`;
  });
  return parts.length ? `: ${parts.join(', ')}` : '';
}

function describeAction(entry) {
  const d = entry.details || {};
  switch (entry.action) {
    case 'login': return 'Logged in';
    case 'login_failed': return `<span class="tag tag-warning">Wrong ${escapeHtml(d.via || 'PIN/password')}</span> entered for this account (${d.attempts} in a row)`;
    case 'recovery_failed': return `<span class="tag tag-warning">Wrong recovery code</span> (${d.attempts} in a row)`;
    case 'account_locked': return `<span class="tag tag-danger">Locked for ${d.minutes} min</span> after ${d.attempts} wrong tries`;
    case 'auto_locked': return 'Screen locked after 10 minutes without use';
    case 'credential_changed': return `Changed their own ${d.credentialType === 'password' ? 'password' : 'PIN'}${d.otherDevicesLoggedOut ? ` (logged out ${d.otherDevicesLoggedOut} other device${d.otherDevicesLoggedOut === 1 ? '' : 's'})` : ''}`;
    case 'password_recovered': return 'Reset their login with the recovery code';
    case 'recovery_code_created': return 'Made a new recovery code';
    case 'logged_out_other_devices': return `Logged out ${d.count} other device${d.count === 1 ? '' : 's'}`;
    case 'data_reset': return `Deleted all data to start fresh${d.removedEmployees ? ' (and removed employee accounts)' : ''}. Copy saved as ${escapeHtml(d.backupFile)}`;
    case 'owner_reset_from_computer': return 'Owner login reset from the shop computer';
    case 'employee_credential_reset': return `Set a temporary ${d.credentialType === 'password' ? 'password' : 'PIN'} for "${escapeHtml(d.employeeName)}"`;
    case 'employee_unlocked': return `Unlocked "${escapeHtml(d.employeeName)}"`;
    case 'logout': return 'Logged out';
    case 'account_setup': return 'Created the owner account';
    case 'employee_added': return `Added employee "${escapeHtml(d.employeeName)}"`;
    case 'employee_updated': return d.previousName ? `Renamed employee "${escapeHtml(d.previousName)}" to "${escapeHtml(d.employeeName)}"` : `Updated employee "${escapeHtml(d.employeeName)}"`;
    case 'employee_removed': return `Removed employee "${escapeHtml(d.employeeName)}"`;
    case 'product_created': return `Created product "${escapeHtml(d.productName)}"`;
    case 'product_edited': return `Edited product "${escapeHtml(d.productName)}"${describeChanges(d.changes)}`;
    case 'fridge_item_created': return `Added fridge item "${escapeHtml(d.productName)}" at ${formatMoney(d.sellingPrice)} each${d.openingStock ? `, ${d.openingStock} in fridge` : ''}`;
    case 'fridge_item_edited': return `Edited fridge item "${escapeHtml(d.productName)}"${describeChanges(d.changes)}`;
    case 'fridge_item_deleted': return `Deleted fridge item "${escapeHtml(d.productName)}"`;
    case 'fridge_stock_added': return `Added ${d.quantityAdded} to fridge item "${escapeHtml(d.productName)}"`;
    case 'fridge_counted': return `Counted the fridge: ${(d.items || []).map((i) => `${escapeHtml(i.productName)} ${i.from} → ${i.to}`).join(', ')}`;
    case 'moved_to_fridge': return `Moved ${d.packs} pack(s) of "${escapeHtml(d.sourceProductName)}" to the fridge (+${d.quantityAdded} "${escapeHtml(d.productName)}")`;
    case 'product_deleted': return `Deleted product "${escapeHtml(d.productName)}"`;
    case 'stock_received': return `Added ${d.quantityAdded} stock to "${escapeHtml(d.productName)}"`;
    case 'sale_recorded': return `Recorded ${d.channel === 'fridge' ? 'fridge ' : ''}sale #${d.saleId} (${formatMoney(d.total)}${d.paymentStatus !== 'paid' ? `, ${d.paymentStatus}` : ''})`;
    case 'sale_deleted': return `Deleted sale #${d.saleId} (${formatMoney(d.total)}) and restocked its items`;
    case 'payment_collected': return `Collected ${formatMoney(d.amount)} on sale #${d.saleId}`;
    case 'opening_balance_added': return `Added opening balance of ${formatMoney(d.amount)} owed by ${escapeHtml(d.customerName || '')}${d.note ? ` (${escapeHtml(d.note)})` : ''}`;
    case 'opening_balance_deleted': return `Deleted opening balance of ${formatMoney(d.amount)} for ${escapeHtml(d.customerName || '')}`;
    default: return entry.action;
  }
}

function employeeStatus(e) {
  if (e.lockedForMs > 0) {
    return `<span class="tag tag-danger">Locked · ${Math.ceil(e.lockedForMs / 60000)} min</span>`;
  }
  if (e.mustChange) return '<span class="tag tag-warning">Must choose own login</span>';
  return '<span class="tag tag-success">Active</span>';
}

async function loadEmployees() {
  employees = await api.get('/api/accounts');
  const rowsEl = document.getElementById('employee-rows');
  const emptyEl = document.getElementById('employee-empty');
  emptyEl.hidden = employees.length > 0;
  if (employees.length === 0) {
    emptyEl.innerHTML = renderEmptyState({ title: 'No employee accounts yet', message: 'Add one using the form above.' });
  }
  rowsEl.innerHTML = employees
    .map(
      (e) => `
        <tr>
          <td>${escapeHtml(e.name)}</td>
          <td>${e.credentialType === 'password' ? 'Password' : 'PIN'}</td>
          <td>${employeeStatus(e)}</td>
          <td>${escapeHtml(e.createdAt)}</td>
          <td style="white-space:nowrap">
            ${e.lockedForMs > 0 ? `<button class="btn btn-secondary btn-small" data-unlock="${e.id}">Unlock</button>` : ''}
            <button class="btn btn-secondary btn-small" data-edit="${e.id}">Reset Login</button>
            <button class="btn btn-danger btn-small" data-delete="${e.id}">Remove</button>
          </td>
        </tr>
      `
    )
    .join('');
}

async function loadActivity() {
  const entries = await api.get('/api/activity-log?limit=200');
  const rowsEl = document.getElementById('activity-rows');
  const emptyEl = document.getElementById('activity-empty');
  emptyEl.hidden = entries.length > 0;
  if (entries.length === 0) {
    emptyEl.innerHTML = renderEmptyState({ title: 'No activity yet', message: 'Actions taken across the app will show up here.' });
  }
  rowsEl.innerHTML = entries
    .map(
      (entry) => `
        <tr>
          <td>${escapeHtml(entry.createdAt)}</td>
          <td>${escapeHtml(entry.userName)}</td>
          <td>${escapeHtml(entry.action)}</td>
          <td>${describeAction(entry)}</td>
        </tr>
      `
    )
    .join('');
}

const form = document.getElementById('employee-form');
const formError = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-btn');
const cancelBtn = document.getElementById('cancel-edit');
const formTitle = document.getElementById('form-title');
const empChoice = setupCredentialChoice({
  group: document.getElementById('emp-type'),
  secret: document.getElementById('emp-pin'),
  secretLabel: document.getElementById('emp-secret-label'),
  words: {
    pin: 'Temporary PIN (6 to 12 digits)',
    password: 'Temporary password (at least 8 characters)',
  },
});
const secretHelp = document.getElementById('emp-secret-help');

function startEdit(id) {
  const emp = employees.find((e) => e.id === id);
  if (!emp) return;
  editingId = id;
  document.getElementById('emp-name').value = emp.name;
  empChoice.set(emp.credentialType);
  secretHelp.textContent = 'Leave blank to only rename. A new one is temporary: they choose their own at next login, and they are logged out now.';
  formTitle.textContent = `Reset login for ${emp.name}`;
  submitBtn.textContent = 'Save Changes';
  cancelBtn.hidden = false;
}

function resetForm() {
  editingId = null;
  form.reset();
  empChoice.set('pin');
  secretHelp.textContent = 'Tell them this once. They choose their own the first time they log in.';
  formTitle.textContent = 'Add Employee';
  submitBtn.textContent = 'Add Employee';
  cancelBtn.hidden = true;
  formError.hidden = true;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.hidden = true;

  const secret = document.getElementById('emp-pin').value;
  const payload = {
    name: document.getElementById('emp-name').value,
    credentialType: empChoice.type,
    secret,
  };
  const problem = !payload.name.trim()
    ? 'Enter a name.'
    : !secret && editingId
      ? null
      : !secret
        ? `Enter a temporary ${empChoice.type === 'password' ? 'password' : 'PIN'}.`
        : empChoice.problem();
  if (problem) {
    formError.textContent = problem;
    formError.hidden = false;
    return;
  }

  setButtonLoading(submitBtn, true);
  try {
    if (editingId) {
      if (!payload.secret) delete payload.secret;
      await api.put(`/api/accounts/${editingId}`, payload);
      showToast('Employee updated.');
    } else {
      await api.post('/api/accounts', payload);
      showToast('Employee added.');
    }
    resetForm();
    await loadEmployees();
  } catch (err) {
    formError.textContent = err.message;
    formError.hidden = false;
  } finally {
    setButtonLoading(submitBtn, false);
  }
});

cancelBtn.addEventListener('click', resetForm);

document.getElementById('employee-rows').addEventListener('click', async (e) => {
  const editId = e.target.dataset.edit;
  const deleteId = e.target.dataset.delete;

  if (editId) startEdit(Number(editId));

  const unlockId = e.target.dataset.unlock;
  if (unlockId) {
    try {
      await api.post(`/api/accounts/${unlockId}/unlock`);
      showToast('Account unlocked.');
      await loadEmployees();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  if (deleteId) {
    const emp = employees.find((x) => x.id === Number(deleteId));
    if (!emp) return;
    const ok = await confirmDialog({
      title: 'Remove employee account',
      message: `Remove employee account "${emp.name}"? They will no longer be able to log in.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`/api/accounts/${deleteId}`);
      showToast('Employee removed.');
      await loadEmployees();
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

(async function init() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'owner') {
    document.getElementById('denied-card').hidden = false;
    return;
  }
  document.getElementById('owner-only-content').hidden = false;
  document.getElementById('employee-rows').innerHTML = skeletonRows(5, 2);
  document.getElementById('activity-rows').innerHTML = skeletonRows(4, 4);
  try {
    await Promise.all([loadEmployees(), loadActivity()]);
  } catch (err) {
    showToast(err.message, true);
  }
})();
