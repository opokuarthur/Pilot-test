let customers = [];
let editingId = null;

const form = document.getElementById('customer-form');
const formError = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-btn');
const cancelBtn = document.getElementById('cancel-edit');
const formTitle = document.getElementById('form-title');
const rowsEl = document.getElementById('customer-rows');
const emptyState = document.getElementById('empty-state');
const searchInput = document.getElementById('search');

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

async function loadCustomers(query = '') {
  const url = query ? `/api/customers?q=${encodeURIComponent(query)}` : '/api/customers';
  customers = await api.get(url);
  renderRows();
}

function renderRows() {
  emptyState.hidden = customers.length > 0;
  if (customers.length === 0) {
    emptyState.innerHTML = searchInput.value.trim()
      ? renderEmptyState({ title: 'No customers match', message: 'Try a different search term.' })
      : renderEmptyState({ title: 'No customers yet', message: 'Add your first customer using the form above.' });
  }
  rowsEl.innerHTML = customers
    .map(
      (c) => `
        <tr>
          <td><a href="/customer-detail.html?id=${c.id}">${escapeHtml(c.name)}</a></td>
          <td>${c.phone ? escapeHtml(c.phone) : '–'}</td>
          <td>${formatMoney(c.totalSales)}</td>
          <td>${c.outstanding > 0 ? `<span class="tag low-stock">${formatMoney(c.outstanding)}</span>` : formatMoney(0)}</td>
          <td>${c.lastSaleAt ? escapeHtml(c.lastSaleAt) : '–'}</td>
          <td style="white-space:nowrap">
            <a class="btn btn-secondary btn-small" href="/customer-detail.html?id=${c.id}#opening">Add Old Debt</a>
            <button class="btn btn-secondary btn-small" data-edit="${c.id}">Edit</button>
            <button class="btn btn-danger btn-small" data-delete="${c.id}">Delete</button>
          </td>
        </tr>
      `
    )
    .join('');
}

function startEdit(id) {
  const customer = customers.find((c) => c.id === id);
  if (!customer) return;

  editingId = id;
  form.elements.name.value = customer.name;
  form.elements.phone.value = customer.phone || '';
  form.elements.notes.value = customer.notes || '';

  setOpeningVisible(false);
  formTitle.textContent = `Edit ${customer.name}`;
  submitBtn.textContent = 'Save Changes';
  cancelBtn.hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// "Already owes" is only for a new customer; existing ones use "Add Old Debt" on their page.
function setOpeningVisible(on) {
  document.getElementById('opening-field').hidden = !on;
  document.getElementById('opening-note-field').hidden = !on;
}

function resetForm() {
  editingId = null;
  form.reset();
  setOpeningVisible(true);
  formTitle.textContent = 'Add Customer';
  submitBtn.textContent = 'Add Customer';
  cancelBtn.hidden = true;
  formError.hidden = true;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.hidden = true;

  const payload = {
    name: form.elements.name.value,
    phone: form.elements.phone.value || null,
    notes: form.elements.notes.value || null,
  };

  setButtonLoading(submitBtn, true);
  try {
    if (editingId) {
      await api.put(`/api/customers/${editingId}`, payload);
      showToast('Customer updated.');
    } else {
      const opening = Number(form.elements.openingBalance.value);
      if (form.elements.openingBalance.value && !(opening >= 0)) {
        throw new Error('"Already owes" must be an amount, or left empty.');
      }
      if (opening > 0) {
        payload.openingBalance = opening;
        payload.openingNote = form.elements.openingNote.value.trim() || null;
      }
      await api.post('/api/customers', payload);
      showToast(opening > 0 ? `Customer added, owing ${formatMoney(opening)}.` : 'Customer added.');
    }
    resetForm();
    await loadCustomers(searchInput.value);
  } catch (err) {
    formError.textContent = err.message;
    formError.hidden = false;
  } finally {
    setButtonLoading(submitBtn, false);
  }
});

cancelBtn.addEventListener('click', resetForm);

rowsEl.addEventListener('click', async (e) => {
  const editId = e.target.dataset.edit;
  const deleteId = e.target.dataset.delete;

  if (editId) startEdit(Number(editId));

  if (deleteId) {
    const customer = customers.find((c) => c.id === Number(deleteId));
    if (!customer) return;
    const ok = await confirmDialog({
      title: 'Delete customer',
      message: `Delete "${customer.name}" from the customer list? Their past sales records are kept.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;

    try {
      await api.delete(`/api/customers/${deleteId}`);
      showToast('Customer deleted.');
      if (editingId === Number(deleteId)) resetForm();
      await loadCustomers(searchInput.value);
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

let searchTimeout;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => loadCustomers(searchInput.value), 200);
});

(async function init() {
  rowsEl.innerHTML = skeletonRows(6);
  try {
    await loadCustomers();
  } catch (err) {
    showToast(err.message, true);
  }
})();
