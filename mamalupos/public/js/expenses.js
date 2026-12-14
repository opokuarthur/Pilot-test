let expenses = [];
let editingId = null;

const form = document.getElementById('expense-form');
const formError = document.getElementById('form-error');
const submitBtn = document.getElementById('submit-btn');
const cancelBtn = document.getElementById('cancel-edit');
const formTitle = document.getElementById('form-title');
const rowsEl = document.getElementById('expense-rows');
const emptyState = document.getElementById('empty-state');
const searchInput = document.getElementById('search');
const knownCategoriesList = document.getElementById('known-categories');
const dateInput = document.getElementById('date');

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadExpenses(query = '') {
  const url = query ? `/api/expenses?q=${encodeURIComponent(query)}` : '/api/expenses';
  expenses = await api.get(url);
  renderRows();
}

async function loadCategories() {
  const categories = await api.get('/api/expenses/categories');
  knownCategoriesList.innerHTML = categories.map((c) => `<option value="${escapeHtml(c)}">`).join('');
}

function renderRows() {
  emptyState.hidden = expenses.length > 0;
  if (expenses.length === 0) {
    emptyState.innerHTML = searchInput.value.trim()
      ? renderEmptyState({ title: 'No expenses match', message: 'Try a different search term.' })
      : renderEmptyState({ title: 'No expenses yet', message: 'Record your first expense using the form above.' });
  }
  rowsEl.innerHTML = expenses
    .map(
      (e) => `
        <tr>
          <td>${escapeHtml(e.date)}</td>
          <td>${escapeHtml(e.itemName)}</td>
          <td><span class="tag">${escapeHtml(e.category)}</span></td>
          <td>${e.vendor ? escapeHtml(e.vendor) : '–'}</td>
          <td>${escapeHtml(e.paymentMethod)}</td>
          <td>${formatMoney(e.amount)}</td>
          <td>
            <button class="btn btn-secondary btn-small" data-edit="${e.id}">Edit</button>
            <button class="btn btn-danger btn-small" data-delete="${e.id}">Delete</button>
          </td>
        </tr>
      `
    )
    .join('');
}

function startEdit(id) {
  const expense = expenses.find((e) => e.id === id);
  if (!expense) return;

  editingId = id;
  form.elements.itemName.value = expense.itemName;
  form.elements.vendor.value = expense.vendor || '';
  form.elements.category.value = expense.category;
  form.elements.amount.value = expense.amount;
  form.elements.date.value = expense.date;
  form.elements.paymentMethod.value = expense.paymentMethod;
  form.elements.description.value = expense.description || '';
  form.elements.notes.value = expense.notes || '';

  formTitle.textContent = `Edit ${expense.itemName}`;
  submitBtn.textContent = 'Save Changes';
  cancelBtn.hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetForm() {
  editingId = null;
  form.reset();
  dateInput.value = todayIso();
  formTitle.textContent = 'Record New Expense';
  submitBtn.textContent = 'Record Expense';
  cancelBtn.hidden = true;
  formError.hidden = true;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.hidden = true;

  const payload = {
    itemName: form.elements.itemName.value,
    vendor: form.elements.vendor.value || null,
    category: form.elements.category.value,
    amount: form.elements.amount.value,
    date: form.elements.date.value,
    paymentMethod: form.elements.paymentMethod.value,
    description: form.elements.description.value || null,
    notes: form.elements.notes.value || null,
  };

  setButtonLoading(submitBtn, true);
  try {
    if (editingId) {
      await api.put(`/api/expenses/${editingId}`, payload);
      showToast('Expense updated.');
    } else {
      await api.post('/api/expenses', payload);
      showToast('Expense recorded.');
    }
    resetForm();
    await loadExpenses(searchInput.value);
    await loadCategories();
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

  if (editId) {
    startEdit(Number(editId));
  }

  if (deleteId) {
    const expense = expenses.find((x) => x.id === Number(deleteId));
    if (!expense) return;
    const ok = await confirmDialog({
      title: 'Delete expense',
      message: `Delete the "${expense.itemName}" expense? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;

    try {
      await api.delete(`/api/expenses/${deleteId}`);
      showToast('Expense deleted.');
      if (editingId === Number(deleteId)) resetForm();
      await loadExpenses(searchInput.value);
      await loadCategories();
    } catch (err) {
      showToast(err.message, true);
    }
  }
});

let searchTimeout;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => loadExpenses(searchInput.value), 200);
});

(async function init() {
  dateInput.value = todayIso();
  rowsEl.innerHTML = skeletonRows(7);
  try {
    await loadExpenses();
    await loadCategories();
  } catch (err) {
    showToast(err.message, true);
  }
})();
