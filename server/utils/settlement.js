/**
 * Greedy minimum-transaction settlement.
 * @param {Array<{ id: string, name: string, balance: number }>} balances
 * @returns {{ balances: typeof balances, transactions: Array<{ from: string, to: string, amount: number }> }}
 */
function computeSettlement(balances, ledger = new Map()) {
  const creditors = [];
  const debtors = [];

  for (const person of balances) {
    const rounded = Math.round(person.balance * 100) / 100;
    if (rounded > 0.01) {
      creditors.push({ ...person, balance: rounded });
    } else if (rounded < -0.01) {
      debtors.push({ ...person, balance: rounded });
    }
  }

  creditors.sort((a, b) => b.balance - a.balance);
  debtors.sort((a, b) => a.balance - b.balance);

  const transactions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amount = Math.min(Math.abs(debtor.balance), creditor.balance);
    const roundedAmount = Math.round(amount * 100) / 100;

    if (roundedAmount > 0) {
      transactions.push({
        from: debtor.name,
        fromId: debtor.id,
        to: creditor.name,
        toId: creditor.id,
        amount: roundedAmount,
        explanation: buildTransactionExplanation(debtor, creditor, roundedAmount, ledger),
      });
    }

    debtor.balance += roundedAmount;
    creditor.balance -= roundedAmount;

    if (Math.abs(debtor.balance) < 0.01) i += 1;
    if (creditor.balance < 0.01) j += 1;
  }

  return {
    balances: balances.map((b) => ({
      ...b,
      balance: Math.round(b.balance * 100) / 100,
    })),
    transactions,
  };
}

/**
 * Build per-participant net balances from expenses.
 */
function buildBalances(participants, expenses) {
  const map = new Map();
  for (const p of participants) {
    map.set(String(p._id), {
      id: String(p._id),
      name: p.name,
      totalPaid: 0,
      totalOwed: 0,
      balance: 0,
    });
  }

  for (const expense of expenses) {
    const paidById = String(expense.paidBy._id || expense.paidBy);
    const amount = toMoney(expense.amount);
    const payer = map.get(paidById);
    if (payer) payer.totalPaid = toMoney(payer.totalPaid + amount);

    const shares = getShares(expense);
    for (const [participantId, share] of shares) {
      const person = map.get(participantId);
      if (person) person.totalOwed = toMoney(person.totalOwed + share);
    }
  }

  const balances = [];
  for (const person of map.values()) {
    person.balance = Math.round((person.totalPaid - person.totalOwed) * 100) / 100;
    balances.push(person);
  }

  balances.sort((a, b) => b.balance - a.balance);
  return balances;
}

function getShares(expense) {
  const participantIds = expense.participants.map((p) => String(p._id || p));
  const amount = toMoney(expense.amount);

  if (expense.splitType === 'custom' && expense.customSplits?.length) {
    const shares = new Map();
    for (const split of expense.customSplits) {
      const id = String(split.participantId._id || split.participantId);
      shares.set(id, toMoney((shares.get(id) || 0) + Number(split.amount || 0)));
    }
    return shares;
  }

  const amountInCents = Math.round(amount * 100);
  const baseShare = Math.floor(amountInCents / participantIds.length);
  let remainder = amountInCents % participantIds.length;
  const shares = new Map();
  for (const id of participantIds) {
    const cents = baseShare + (remainder > 0 ? 1 : 0);
    shares.set(id, cents / 100);
    remainder -= 1;
  }
  return shares;
}

function expenseReason(expense) {
  const title = (expense.title || '').trim() || 'Expense';
  const notes = (expense.notes || '').trim();
  if (notes && notes.toLowerCase() !== title.toLowerCase()) {
    return `${title} — ${notes}`;
  }
  return title;
}

function buildLedger(participants, expenses) {
  const ledger = new Map();
  for (const p of participants) {
    ledger.set(String(p._id), {
      id: String(p._id),
      name: p.name,
      paidItems: [],
      owedItems: [],
    });
  }

  const sortedExpenses = [...expenses].sort((a, b) => new Date(b.date) - new Date(a.date));

  for (const expense of sortedExpenses) {
    const payerId = String(expense.paidBy._id || expense.paidBy);
    const payerName = expense.paidBy.name || ledger.get(payerId)?.name || 'Unknown';
    const common = {
      expenseId: String(expense._id),
      title: (expense.title || '').trim() || 'Expense',
      reason: expenseReason(expense),
      amount: toMoney(expense.amount),
      date: expense.date,
      paidBy: payerName,
    };

    const payer = ledger.get(payerId);
    if (payer) payer.paidItems.push({ ...common, role: 'paid' });

    const shares = getShares(expense);
    for (const [participantId, share] of shares) {
      const person = ledger.get(participantId);
      if (person) {
        person.owedItems.push({ ...common, share: toMoney(share), role: 'share' });
      }
    }
  }

  return ledger;
}

function toMoney(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function buildTransactionExplanation(debtor, creditor, amount, ledger) {
  const debtorLedger = ledger.get(debtor.id);
  const creditorLedger = ledger.get(creditor.id);
  const debtorNet = buildPersonExplanation(debtor, debtorLedger, 'pays');
  const creditorNet = buildPersonExplanation(creditor, creditorLedger, 'receives');

  return {
    summary: `${debtor.name} pays ${creditor.name} ${toMoney(amount)}. ${debtor.name} owes ${toMoney(Math.abs(debtorNet.balance))} net (share ${toMoney(debtorNet.totalOwed)} − paid ${toMoney(debtorNet.totalPaid)}). ${creditor.name} is owed ${toMoney(creditorNet.balance)} net (paid ${toMoney(creditorNet.totalPaid)} − share ${toMoney(creditorNet.totalOwed)}).`,
    transferAmount: toMoney(amount),
    debtor: debtorNet,
    creditor: creditorNet,
  };
}

function buildPersonExplanation(person, ledgerEntry, role) {
  const paidItems = ledgerEntry?.paidItems || [];
  const owedItems = ledgerEntry?.owedItems || [];
  const totalPaid = toMoney(person.totalPaid);
  const totalOwed = toMoney(person.totalOwed);
  const balance = toMoney(person.totalPaid - person.totalOwed);

  return {
    id: person.id,
    name: person.name,
    role,
    totalPaid,
    totalOwed,
    balance,
    items: role === 'pays' ? owedItems : paidItems,
  };
}

module.exports = { computeSettlement, buildBalances, buildLedger, getShares };
