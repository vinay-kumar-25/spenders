const API = '';

const state = {
  currentGroup: null,
  participants: [],
  expenses: [],
  settlement: null,
  teamAccessRequired: false,
  teamCode: localStorage.getItem('spendersTeamCode') || '',
};

const $ = (sel) => document.querySelector(sel);

function formatMoney(n) {
  return `Rs. ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatSignedMoney(n) {
  const amount = Number(n);
  if (Math.abs(amount) < 0.01) return formatMoney(0);
  return `${amount > 0 ? '+' : '-'}${formatMoney(Math.abs(amount))}`;
}

function formatDate(d) {
  return new Date(d).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (state.teamCode) headers['x-team-access-code'] = state.teamCode;

  const res = await fetch(`${API}${path}`, {
    headers,
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

function showToast(msg, type = 'success') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  setTimeout(() => el.classList.add('hidden'), 3000);
}

function setView(name) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${name}`)?.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === name);
  });
}

async function initializeAccess() {
  try {
    const status = await api('/team-access/status');
    state.teamAccessRequired = status.enabled;
    $('#btn-team-lock').classList.toggle('hidden', !status.enabled);

    if (!status.enabled || state.teamCode) {
      setView('home');
      await loadGroups();
      return;
    }

    setView('access');
  } catch (err) {
    setView('access');
    showToast(err.message, 'error');
  }
}

function showGroupNav(show) {
  ['nav-dashboard', 'nav-expenses', 'nav-settlement'].forEach((id) => {
    document.getElementById(id).classList.toggle('hidden', !show);
  });
}

function participantName(id) {
  const p = state.participants.find((x) => String(x._id) === String(id));
  return p?.name || 'Unknown';
}

function participantColor(idOrName) {
  const key = String(idOrName || 'unknown');
  const colors = [
    '#2563eb',
    '#16a34a',
    '#dc2626',
    '#9333ea',
    '#ea580c',
    '#0891b2',
    '#be123c',
    '#4f46e5',
    '#0f766e',
    '#a16207',
    '#7c3aed',
    '#15803d',
  ];
  const participantIndex = state.participants.findIndex(
    (p) => String(p._id) === key || p.name.toLowerCase() === key.toLowerCase()
  );
  if (participantIndex >= 0) return colors[participantIndex % colors.length];

  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return colors[hash % colors.length];
}

function participantBadgeHtml(person, fallbackName = '') {
  const id = String(person?._id || person?.id || person || fallbackName);
  const name = person?.name || fallbackName || participantName(id);
  return `<span class="person-badge" style="--person-color:${participantColor(id)}">${escapeHtml(name)}</span>`;
}

function participantBadgesHtml(people) {
  return (people || []).map((p) => participantBadgeHtml(p)).join('');
}

async function loadGroups() {
  const groups = await api('/groups');
  const container = $('#groups-list');
  if (!groups.length) {
    container.innerHTML = '<p class="empty-state">No groups yet. Create one above.</p>';
    return;
  }
  container.innerHTML = groups
    .map(
      (g) => `
    <article class="group-card" data-id="${g._id}">
      <h3>${escapeHtml(g.groupName)}</h3>
      <p>${escapeHtml(g.description || 'No description')}</p>
      <p class="hint">${formatDate(g.createdDate)}</p>
    </article>`
    )
    .join('');
  container.querySelectorAll('.group-card').forEach((card) => {
    card.addEventListener('click', () => openGroup(card.dataset.id));
  });
}

async function openGroup(groupId) {
  const group = await api(`/groups/${groupId}`);
  state.currentGroup = group;
  showGroupNav(true);
  await Promise.all([loadParticipants(), loadExpenses(), loadSettlement()]);
  $('#group-title').textContent = group.groupName;
  $('#group-eyebrow').textContent = group.description || 'Expense group';
  $('#expenses-subtitle').textContent = `Expenses for ${group.groupName}`;
  setView('dashboard');
  renderDashboard();
  populateFilters();
}

async function loadParticipants() {
  if (!state.currentGroup) return;
  state.participants = await api(`/participants?groupId=${state.currentGroup._id}`);
  renderParticipants();
  updateExpenseFormParticipants();
}

async function loadExpenses() {
  if (!state.currentGroup) return;
  const params = new URLSearchParams({ groupId: state.currentGroup._id });

  const viewMode = $('#filter-view-mode')?.value;
  const participantId = $('#filter-participant')?.value;
  const category = $('#filter-category')?.value?.trim();

  if (viewMode === 'day' && $('#filter-date')?.value) {
    params.set('date', $('#filter-date').value);
  } else if (viewMode === 'month' && $('#filter-month')?.value) {
    params.set('month', $('#filter-month').value);
  }
  if (participantId) params.set('participantId', participantId);
  if (category) params.set('category', category);

  state.expenses = await api(`/expenses?${params}`);
  renderExpenses();
}

async function loadSettlement() {
  if (!state.currentGroup) return;
  state.settlement = await api(`/settlements?groupId=${state.currentGroup._id}`);
  renderSettlement();
}

function renderDashboard() {
  const s = state.settlement;
  const total = s?.totalExpenses ?? state.expenses.reduce((a, e) => a + e.amount, 0);
  const participants = state.participants.length;
  const pending = s?.pendingSettlements ?? 0;

  $('#stats-grid').innerHTML = `
    <div class="stat-card"><div class="label">Total Expenses</div><div class="value">${formatMoney(total)}</div></div>
    <div class="stat-card"><div class="label">Participants</div><div class="value">${participants}</div></div>
    <div class="stat-card"><div class="label">Pending Settlements</div><div class="value">${pending}</div></div>
    <div class="stat-card"><div class="label">Expense Count</div><div class="value">${state.expenses.length}</div></div>
  `;

  const recent = state.expenses.slice(0, 5);
  const recentEl = $('#recent-expenses');
  recentEl.innerHTML = recent.length
    ? recent.map((e) => `<div class="expense-card">${expenseCardBody(e)}</div>`).join('')
    : '<p class="empty-state">No expenses yet.</p>';
}

function renderParticipants() {
  const list = $('#participants-list');
  if (!state.participants.length) {
    list.innerHTML = '<li class="empty-state">Add participants to start tracking expenses.</li>';
    return;
  }
  list.innerHTML = state.participants
    .map(
      (p) => `
    <li class="participant-item" data-id="${p._id}">
      ${participantBadgeHtml(p)}
      <div class="participant-actions">
        <button type="button" class="btn btn-ghost btn-sm btn-edit-participant">Edit</button>
        <button type="button" class="btn btn-danger btn-sm btn-delete-participant">Remove</button>
      </div>
    </li>`
    )
    .join('');

  list.querySelectorAll('.btn-edit-participant').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const li = e.target.closest('.participant-item');
      const current = state.participants.find((p) => p._id === li.dataset.id);
      const name = prompt('Edit participant name:', current?.name);
      if (!name?.trim()) return;
      try {
        await api(`/participants/${li.dataset.id}`, {
          method: 'PUT',
          body: JSON.stringify({ name: name.trim() }),
        });
        showToast('Participant updated');
        await refreshGroupData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  list.querySelectorAll('.btn-delete-participant').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const li = e.target.closest('.participant-item');
      if (!confirm('Remove this participant? Related expenses will be deleted.')) return;
      try {
        await api(`/participants/${li.dataset.id}`, { method: 'DELETE' });
        showToast('Participant removed');
        await refreshGroupData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function expenseCardBody(expense) {
  const paidByBadge = participantBadgeHtml(expense.paidBy, participantName(expense.paidBy));
  const participantBadges = participantBadgesHtml(expense.participants);
  return `
    <div class="expense-card-header">
      <h3 class="expense-title">${escapeHtml(expense.title)}</h3>
      <span class="expense-amount">${formatMoney(expense.amount)}</span>
    </div>
    <div class="expense-meta">
      <span>${formatDate(expense.date)}</span>
      <span>Paid by ${paidByBadge}</span>
      <span>${expense.splitType === 'custom' ? 'Custom split' : 'Equal split'}</span>
    </div>
    ${expense.notes?.trim() && expense.notes.trim().toLowerCase() !== (expense.title || '').trim().toLowerCase() ? `<p class="expense-reason">${escapeHtml(expense.notes.trim())}</p>` : ''}
    <div class="expense-meta participant-badges">Split with ${participantBadges}</div>
  `;
}

function renderExpenseCard(expense) {
  return `
    <article class="expense-card" data-id="${expense._id}">
      ${expenseCardBody(expense)}
      <div class="expense-actions">
        <button type="button" class="btn btn-ghost btn-sm btn-edit-expense">Edit</button>
        <button type="button" class="btn btn-danger btn-sm btn-delete-expense">Delete</button>
      </div>
    </article>`;
}

function renderExpenses() {
  const container = $('#expenses-list');
  if (!state.expenses.length) {
    container.innerHTML = '<p class="empty-state">No expenses match your filters.</p>';
    return;
  }

  const viewMode = $('#filter-view-mode')?.value || 'all';

  if (viewMode === 'all' || viewMode === 'day' || viewMode === 'month') {
    const groups = groupExpensesByDate(state.expenses, viewMode);
    container.innerHTML = Object.entries(groups)
      .map(
        ([label, items]) => `
      <section class="date-group">
        <h3 class="date-group-title">${escapeHtml(label)}</h3>
        ${items.map(renderExpenseCard).join('')}
      </section>`
      )
      .join('');
  } else {
    container.innerHTML = state.expenses.map(renderExpenseCard).join('');
  }

  bindExpenseActions(container);
}

function groupExpensesByDate(expenses, mode) {
  const groups = {};
  for (const e of expenses) {
    const d = new Date(e.date);
    const key =
      mode === 'month'
        ? d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
        : formatDate(e.date);
    if (!groups[key]) groups[key] = [];
    groups[key].push(e);
  }
  return groups;
}

function bindExpenseActions(container) {
  container.querySelectorAll('.btn-edit-expense').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = e.target.closest('.expense-card').dataset.id;
      openExpenseModal(state.expenses.find((x) => x._id === id));
    });
  });
  container.querySelectorAll('.btn-delete-expense').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const id = e.target.closest('.expense-card').dataset.id;
      if (!confirm('Delete this expense?')) return;
      try {
        await api(`/expenses/${id}`, { method: 'DELETE' });
        showToast('Expense deleted');
        await refreshGroupData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderSettlement() {
  const s = state.settlement;
  if (!s) return;

  $('#settlement-summary').innerHTML = `
    <div class="stat-card"><div class="label">Total Expenses</div><div class="value">${formatMoney(s.totalExpenses)}</div></div>
    <div class="stat-card"><div class="label">Participants</div><div class="value">${s.participantCount}</div></div>
    <div class="stat-card"><div class="label">Transfers Needed</div><div class="value">${s.pendingSettlements}</div></div>
  `;

  const balanceEl = $('#balance-cards');
  if (!s.balances?.length) {
    balanceEl.innerHTML = '<p class="empty-state">No balance data.</p>';
    return;
  }

  balanceEl.innerHTML = s.balances
    .map((b) => {
      const cls =
        b.balance > 0.01 ? 'balance-positive' : b.balance < -0.01 ? 'balance-negative' : 'balance-neutral';
      return `
      <div class="balance-row">
        <div>
          ${participantBadgeHtml(b)}
          <div class="hint">Paid ${formatMoney(b.totalPaid)} · Owes ${formatMoney(b.totalOwed)}</div>
        </div>
        <span class="${cls}">${formatSignedMoney(b.balance)}</span>
      </div>`;
    })
    .join('');

  const txEl = $('#transactions-list');
  if (!s.transactions?.length) {
    txEl.innerHTML = '<p class="empty-state">Everyone is settled up.</p>';
    return;
  }

  txEl.innerHTML = s.transactions
    .map(
      (t, index) => `
    <div class="transaction-item">
      ${participantBadgeHtml({ id: t.fromId, name: t.from })}
      <span class="transaction-arrow">→</span>
      ${participantBadgeHtml({ id: t.toId, name: t.to })}
      <span class="transaction-amount">${formatMoney(t.amount)}</span>
      <button type="button" class="btn btn-ghost btn-sm btn-explain-transaction" data-index="${index}">Explain</button>
    </div>`
    )
    .join('');

  txEl.querySelectorAll('.btn-explain-transaction').forEach((btn) => {
    btn.addEventListener('click', () => {
      openExplanationModal(s.transactions[Number(btn.dataset.index)]);
    });
  });
}

function openExplanationModal(transaction) {
  const explanation = transaction.explanation || buildClientExplanation(transaction);
  if (!explanation) {
    showToast('Explanation is not available for this settlement', 'error');
    return;
  }

  $('#explain-content').innerHTML = `
    <div class="explain-summary">
      <div class="explain-transfer">
        ${participantBadgeHtml({ id: transaction.fromId, name: transaction.from })}
        <span class="transaction-arrow">→</span>
        ${participantBadgeHtml({ id: transaction.toId, name: transaction.to })}
        <span class="transaction-amount">${formatMoney(transaction.amount)}</span>
      </div>
      <p class="explain-oneline">${escapeHtml(`${transaction.from} pays ${transaction.to} only to settle the net balance. No expense is being repartitioned here.`)}</p>
    </div>
    <div class="reason-grid">
      ${personReasonHtml(explanation.debtor, 'Giver reason', 'giver')}
      ${personReasonHtml(explanation.creditor, 'Taker reason', 'taker')}
    </div>
  `;
  $('#explain-modal').showModal();
}

function expenseReasonFromItem(item) {
  if (item.reason) return item.reason;
  const title = (item.title || '').trim() || 'Expense';
  const notes = (item.notes || '').trim();
  if (notes && notes.toLowerCase() !== title.toLowerCase()) return `${title} — ${notes}`;
  return title;
}

function expenseReasonFromExpense(expense) {
  const title = (expense.title || '').trim() || 'Expense';
  const notes = (expense.notes || '').trim();
  if (notes && notes.toLowerCase() !== title.toLowerCase()) return `${title} — ${notes}`;
  return title;
}

function buildClientExplanation(transaction) {
  const balances = state.settlement?.balances || [];
  const debtorBalance = balances.find((b) => String(b.id) === String(transaction.fromId));
  const creditorBalance = balances.find((b) => String(b.id) === String(transaction.toId));
  if (!debtorBalance || !creditorBalance) return null;

  const debtor = buildClientPersonExplanation(debtorBalance, 'pays');
  const creditor = buildClientPersonExplanation(creditorBalance, 'receives');

  return {
    summary: `${transaction.from} pays ${transaction.to} ${formatMoney(transaction.amount)}. ${transaction.from} owes ${formatMoney(Math.abs(debtor.balance))} net. ${transaction.to} is owed ${formatMoney(creditor.balance)} net.`,
    transferAmount: Number(transaction.amount),
    debtor,
    creditor,
  };
}

function buildClientPersonExplanation(person, role) {
  const personId = String(person.id);
  const items = [];

  for (const expense of state.expenses) {
    const payerId = String(expense.paidBy?._id || expense.paidBy);
    const base = {
      expenseId: String(expense._id),
      title: expense.title,
      reason: expenseReasonFromExpense(expense),
      amount: Number(expense.amount),
      date: expense.date,
      paidBy: expense.paidBy?.name || participantName(expense.paidBy),
    };

    if (role === 'receives' && payerId === personId) {
      items.push({ ...base, role: 'paid' });
      continue;
    }

    if (role === 'pays') {
      const shares = getClientExpenseShares(expense);
      if (shares.has(personId)) {
        items.push({ ...base, share: shares.get(personId), role: 'share' });
      }
    }
  }

  items.sort((a, b) => new Date(b.date) - new Date(a.date));

  const totalPaid = Number(person.totalPaid || 0);
  const totalOwed = Number(person.totalOwed || 0);

  return {
    id: person.id,
    name: person.name,
    role,
    totalPaid,
    totalOwed,
    balance: roundMoney(totalPaid - totalOwed),
    items,
  };
}

function getClientExpenseShares(expense) {
  const shares = new Map();
  const participantIds = (expense.participants || []).map((p) => String(p._id || p));

  if (expense.splitType === 'custom' && expense.customSplits?.length) {
    expense.customSplits.forEach((split) => {
      const id = String(split.participantId?._id || split.participantId);
      shares.set(id, roundMoney((shares.get(id) || 0) + Number(split.amount || 0)));
    });
    return shares;
  }

  const cents = Math.round(Number(expense.amount || 0) * 100);
  const baseShare = Math.floor(cents / participantIds.length);
  let remainder = cents % participantIds.length;
  participantIds.forEach((id) => {
    const share = baseShare + (remainder > 0 ? 1 : 0);
    shares.set(id, share / 100);
    remainder -= 1;
  });
  return shares;
}

function roundMoney(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function personReasonHtml(person, heading) {
  const items =
    person.items ||
    (person.role === 'pays' ? person.owedItems : person.role === 'receives' ? person.paidItems : null) ||
    person.owedItems ||
    person.paidItems ||
    [];
  const isPayer = person.role === 'pays' || (!person.role && items[0]?.share != null);
  const netLine = isPayer
    ? `Owes ${formatMoney(Math.abs(person.balance))} net — share ${formatMoney(person.totalOwed)} minus paid ${formatMoney(person.totalPaid)}.`
    : `Owed ${formatMoney(person.balance)} net — paid ${formatMoney(person.totalPaid)} minus share ${formatMoney(person.totalOwed)}.`;
  const listLabel = isPayer ? 'Their share of expenses' : 'Expenses they paid for the group';
  const rows = items.length
    ? items.map((item) => ledgerRowHtml(item, isPayer)).join('')
    : '<li class="ledger-empty">No related expenses.</li>';

  return `
    <section class="reason-card">
      <h3>${escapeHtml(heading)} · ${participantBadgeHtml(person)}</h3>
      <p class="reason-net">${escapeHtml(netLine)}</p>
      <h4>${escapeHtml(listLabel)}</h4>
      <ul class="ledger-list">${rows}</ul>
    </section>`;
}

function ledgerRowHtml(item, isPayer) {
  const amount = isPayer ? item.share : item.amount;
  const paidBy =
    isPayer && item.paidBy ? ` · paid by ${item.paidBy}` : '';
  return `
    <li>
      <strong>${formatMoney(amount)}</strong>
      <span>${escapeHtml(expenseReasonFromItem(item))}${escapeHtml(paidBy)} · ${formatDate(item.date)}</span>
    </li>`;
}

function personReasonHtml(person, heading, role) {
  const totalPaid = roundMoney(person.totalPaid);
  const participantAmount = roundMoney(person.totalOwed);
  const commentItems = getRecordedCommentItems(person, role);
  const commentRows = commentItems.length
    ? commentItems.map((item) => recordedCommentRowHtml(item, role)).join('')
    : '<li class="ledger-empty">No comments were added in the related expense records.</li>';
  const reason =
    role === 'giver'
      ? `${person.name} paid less than their participant amount, so they need to give the pending balance.`
      : `${person.name} paid more than their participant amount, so they should receive the extra paid amount.`;
  const differenceLabel = role === 'giver' ? 'Pending balance' : 'Extra paid';
  const differenceAmount =
    role === 'giver'
      ? Math.max(participantAmount - totalPaid, 0)
      : Math.max(totalPaid - participantAmount, 0);

  return `
    <section class="reason-card">
      <h3>${escapeHtml(heading)} ${participantBadgeHtml(person)}</h3>
      <p class="reason-net">${escapeHtml(reason)}</p>
      <div class="reason-amounts">
        <span>Total paid <strong>${formatMoney(totalPaid)}</strong></span>
        <span>Participant amount <strong>${formatMoney(participantAmount)}</strong></span>
        <span>${escapeHtml(differenceLabel)} <strong>${formatMoney(differenceAmount)}</strong></span>
      </div>
      <h4>${role === 'giver' ? 'Comments from their shares' : 'Comments from their payments'}</h4>
      <ul class="ledger-list">${commentRows}</ul>
    </section>`;
}

function getRecordedCommentItems(person, role) {
  if (person.items?.length) return person.items;
  if (role === 'giver') return person.owedItems || [];
  return person.paidItems || [];
}

function recordedCommentRowHtml(item, role) {
  const amount = role === 'giver' ? item.share : item.amount;
  const comment = item.notes?.trim() || item.reason || item.title || 'No comment added';
  const paidBy = role === 'giver' && item.paidBy ? ` · paid by ${item.paidBy}` : '';

  return `
    <li>
      <strong>${formatMoney(amount)}</strong>
      <span>${escapeHtml(comment)}${escapeHtml(paidBy)} · ${formatDate(item.date)}</span>
    </li>`;
}

function populateFilters() {
  const sel = $('#filter-participant');
  sel.innerHTML =
    '<option value="">All</option>' +
    state.participants.map((p) => `<option value="${p._id}">${escapeHtml(p.name)}</option>`).join('');
}

function updateExpenseFormParticipants() {
  const paidSel = $('#expense-paid-by');
  const checkboxes = $('#expense-participants-checkboxes');

  paidSel.innerHTML = state.participants
    .map((p) => `<option value="${p._id}">${escapeHtml(p.name)}</option>`)
    .join('');

  checkboxes.innerHTML = state.participants
    .map(
      (p) => `
    <label>
      <input type="checkbox" name="participants" value="${p._id}" checked />
      ${escapeHtml(p.name)}
    </label>`
    )
    .join('');

  updateCustomSplitsUI();
}

function updateCustomSplitsUI() {
  const splitType = $('#expense-split-type').value;
  const wrap = $('#custom-splits-wrap');
  wrap.classList.toggle('hidden', splitType !== 'custom');

  if (splitType !== 'custom') return;

  const checked = [...document.querySelectorAll('#expense-participants-checkboxes input:checked')];
  const container = $('#custom-splits-container');
  container.innerHTML = checked
    .map((cb) => {
      const name = participantName(cb.value);
      return `
      <div class="custom-split-row" data-id="${cb.value}">
        ${participantBadgeHtml(cb.value, name)}
        <input type="number" min="0" step="0.01" data-participant-id="${cb.value}" placeholder="Share amount" />
      </div>`;
    })
    .join('');
}

function openExpenseModal(expense = null) {
  if (!state.participants.length) {
    showToast('Add participants before creating an expense', 'error');
    setView('dashboard');
    return;
  }

  const form = $('#form-expense');
  form.reset();
  $('#expense-modal-title').textContent = expense ? 'Edit Expense' : 'Add Expense';
  form.expenseId.value = expense?._id || '';
  form.date.value = expense ? new Date(expense.date).toISOString().slice(0, 10) : todayISO();

  if (expense) {
    form.title.value = expense.title;
    form.amount.value = Number(expense.amount).toFixed(2);
    form.category.value = expense.category || '';
    form.paidBy.value = expense.paidBy?._id || expense.paidBy;
    form.splitType.value = expense.splitType;
    form.notes.value = expense.notes || '';

    const ids = new Set((expense.participants || []).map((p) => p._id || p));
    document.querySelectorAll('#expense-participants-checkboxes input').forEach((cb) => {
      cb.checked = ids.has(cb.value);
    });

    updateCustomSplitsUI();
    if (expense.splitType === 'custom') {
      expense.customSplits?.forEach((s) => {
        const id = s.participantId?._id || s.participantId;
        const input = document.querySelector(`#custom-splits-container input[data-participant-id="${id}"]`);
        if (input) input.value = Number(s.amount).toFixed(2);
      });
    }
  }

  if (!expense) updateExpenseFormParticipants();

  $('#expense-modal').showModal();
}

async function refreshGroupData() {
  await Promise.all([loadParticipants(), loadExpenses(), loadSettlement()]);
  renderDashboard();
  if (document.getElementById('view-settlement').classList.contains('active')) {
    renderSettlement();
  }
}

function collectExpensePayload(form) {
  const participantIds = [...form.querySelectorAll('input[name="participants"]:checked')].map(
    (cb) => cb.value
  );

  const payload = {
    groupId: state.currentGroup._id,
    title: form.title.value,
    amount: Number(form.amount.value),
    date: form.date.value,
    paidBy: form.paidBy.value,
    participants: participantIds,
    splitType: form.splitType.value,
    notes: form.notes.value,
    category: form.category.value || 'General',
  };

  if (payload.splitType === 'custom') {
    payload.customSplits = [...document.querySelectorAll('#custom-splits-container input')].map(
      (input) => ({
        participantId: input.dataset.participantId,
        amount: Number(input.value) || 0,
      })
    );
  }

  return payload;
}

function validateExpensePayload(payload) {
  if (!payload.title.trim()) return 'Expense title is required';
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) return 'Amount must be greater than zero';
  if (!payload.date) return 'Expense date is required';
  if (!payload.paidBy) return 'Select who paid';
  if (!payload.participants.length) return 'Select at least one participant';

  if (payload.splitType === 'custom') {
    const total = payload.customSplits.reduce((sum, split) => sum + Number(split.amount || 0), 0);
    const hasInvalidShare = payload.customSplits.some((split) => !Number.isFinite(split.amount) || split.amount < 0);
    if (hasInvalidShare) return 'Custom split amounts must be valid numbers';
    if (Math.abs(total - payload.amount) > 0.01) {
      return `Custom splits must add up to ${formatMoney(payload.amount)}`;
    }
  }

  return null;
}

function updateFilterVisibility() {
  const mode = $('#filter-view-mode').value;
  $('#filter-date-wrap').classList.toggle('hidden', mode !== 'day');
  $('#filter-month-wrap').classList.toggle('hidden', mode !== 'month');
}

function setupEventListeners() {
  $('#form-team-access').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = e.target.code.value.trim();
    try {
      await api('/team-access/verify', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      state.teamCode = code;
      localStorage.setItem('spendersTeamCode', code);
      showToast('Team access unlocked');
      setView('home');
      await loadGroups();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#btn-team-lock').addEventListener('click', () => {
    state.teamCode = '';
    localStorage.removeItem('spendersTeamCode');
    state.currentGroup = null;
    showGroupNav(false);
    setView('access');
  });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.id === 'btn-team-lock') return;
      if (state.teamAccessRequired && !state.teamCode) {
        setView('access');
        return;
      }
      const view = btn.dataset.view;
      if (view === 'home') {
        state.currentGroup = null;
        showGroupNav(false);
        loadGroups();
      }
      setView(view);
      if (view === 'settlement') renderSettlement();
      if (view === 'dashboard') renderDashboard();
    });
  });

  $('#btn-back-groups').addEventListener('click', () => {
    state.currentGroup = null;
    showGroupNav(false);
    setView('home');
    loadGroups();
  });

  $('#form-create-group').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/groups', {
        method: 'POST',
        body: JSON.stringify({
          groupName: fd.get('groupName'),
          description: fd.get('description'),
          createdDate: fd.get('createdDate') || undefined,
        }),
      });
      showToast('Group created');
      e.target.reset();
      loadGroups();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#form-add-participant').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) return;
    try {
      await api('/participants', {
        method: 'POST',
        body: JSON.stringify({ name, groupId: state.currentGroup._id }),
      });
      showToast('Participant added');
      e.target.reset();
      await refreshGroupData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#btn-go-add-expense').addEventListener('click', () => openExpenseModal());
  $('#btn-open-expense-modal').addEventListener('click', () => openExpenseModal());
  $('#btn-close-modal').addEventListener('click', () => $('#expense-modal').close());
  $('#btn-cancel-expense').addEventListener('click', () => $('#expense-modal').close());
  $('#btn-close-explain').addEventListener('click', () => $('#explain-modal').close());
  $('#btn-ok-explain').addEventListener('click', () => $('#explain-modal').close());

  $('#expense-split-type').addEventListener('change', updateCustomSplitsUI);
  $('#expense-participants-checkboxes').addEventListener('change', updateCustomSplitsUI);

  $('#form-expense').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.participants.length) {
      showToast('Add participants first', 'error');
      return;
    }
    const payload = collectExpensePayload(e.target);
    const validationError = validateExpensePayload(payload);
    if (validationError) {
      showToast(validationError, 'error');
      return;
    }
    const id = e.target.expenseId.value;
    try {
      if (id) {
        await api(`/expenses/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Expense updated');
      } else {
        await api('/expenses', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Expense added');
      }
      $('#expense-modal').close();
      await refreshGroupData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#filter-view-mode').addEventListener('change', () => {
    updateFilterVisibility();
    if (state.currentGroup) loadExpenses();
  });

  ['filter-date', 'filter-month', 'filter-participant'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => {
      if (state.currentGroup) loadExpenses();
    });
  });

  $('#filter-category').addEventListener(
    'input',
    debounce(() => {
      if (state.currentGroup) loadExpenses();
    }, 400)
  );

  $('#btn-clear-filters').addEventListener('click', () => {
    $('#filter-view-mode').value = 'all';
    $('#filter-date').value = '';
    $('#filter-month').value = '';
    $('#filter-participant').value = '';
    $('#filter-category').value = '';
    updateFilterVisibility();
    if (state.currentGroup) loadExpenses();
  });
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

document.addEventListener('DOMContentLoaded', () => {
  const dateInput = document.querySelector('#form-create-group input[name="createdDate"]');
  if (dateInput) dateInput.value = todayISO();
  setupEventListeners();
  updateFilterVisibility();
  initializeAccess();
});
