/**
 * Greedy minimum-transaction settlement.
 * @param {Array<{ id: string, name: string, balance: number }>} balances
 * @returns {{ balances: typeof balances, transactions: Array<{ from: string, to: string, amount: number }> }}
 */
function computeSettlement(balances) {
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

function toMoney(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

module.exports = { computeSettlement, buildBalances, getShares };
