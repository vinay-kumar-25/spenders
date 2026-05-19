const express = require('express');
const Expense = require('../models/Expense');
const Participant = require('../models/Participant');

const router = express.Router();

function buildExpenseQuery(query) {
  const filter = {};
  if (query.groupId) filter.groupId = query.groupId;
  if (query.participantId) {
    filter.$or = [{ participants: query.participantId }, { paidBy: query.participantId }];
  }
  if (query.category) filter.category = new RegExp(`^${escapeRegex(query.category.trim())}$`, 'i');

  if (query.date) {
    const day = new Date(query.date);
    if (Number.isNaN(day.getTime())) return { _id: null };
    const next = new Date(day);
    next.setDate(next.getDate() + 1);
    filter.date = { $gte: day, $lt: next };
  } else if (query.month) {
    const [year, month] = query.month.split('-').map(Number);
    if (!year || !month || month < 1 || month > 12) return { _id: null };
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 1);
    filter.date = { $gte: start, $lt: end };
  }

  return filter;
}

async function validateExpenseBody(body) {
  const {
    groupId,
    title,
    amount,
    date,
    paidBy,
    participants,
    splitType,
    customSplits,
    notes,
    category,
  } = body;

  if (!groupId || !title?.trim() || amount == null || !date || !paidBy || !participants?.length) {
    return { error: 'Missing required expense fields' };
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { error: 'Amount must be greater than zero' };
  }

  const expenseDate = new Date(date);
  if (Number.isNaN(expenseDate.getTime())) return { error: 'Invalid expense date' };
  const normalizedSplitType = splitType || 'equal';
  if (!['equal', 'custom'].includes(normalizedSplitType)) return { error: 'Invalid split type' };

  const participantDocs = await Participant.find({ groupId });
  const validIds = new Set(participantDocs.map((p) => String(p._id)));

  const participantIds = [...new Set(participants.map(String))];
  if (!validIds.has(String(paidBy))) return { error: 'Invalid payer' };
  for (const id of participantIds) {
    if (!validIds.has(id)) return { error: 'Invalid participant in expense' };
  }

  if (normalizedSplitType === 'custom') {
    if (!customSplits?.length) return { error: 'Custom splits are required for custom split type' };
    const includedIds = new Set(participantIds);
    const splitIds = new Set();
    let total = 0;
    for (const split of customSplits) {
      const splitId = String(split.participantId);
      const splitAmount = Number(split.amount);
      if (!validIds.has(splitId) || !includedIds.has(splitId)) {
        return { error: 'Invalid participant in custom split' };
      }
      if (!Number.isFinite(splitAmount) || splitAmount < 0) {
        return { error: 'Custom split amounts must be non-negative numbers' };
      }
      splitIds.add(splitId);
      total += splitAmount;
    }
    if (splitIds.size !== participantIds.length) {
      return { error: 'Custom splits must include every selected participant' };
    }
    if (Math.abs(total - numericAmount) > 0.01) {
      return { error: `Custom splits must sum to expense amount (${amount})` };
    }
  }

  return {
    data: {
      groupId,
      title: title.trim(),
      amount: Math.round(numericAmount * 100) / 100,
      date: expenseDate,
      paidBy,
      participants: participantIds,
      splitType: normalizedSplitType,
      customSplits:
        normalizedSplitType === 'custom'
          ? customSplits.map((split) => ({
              participantId: split.participantId,
              amount: Math.round(Number(split.amount) * 100) / 100,
            }))
          : [],
      notes: notes?.trim() || '',
      category: category?.trim() || 'General',
    },
  };
}

router.get('/', async (req, res) => {
  try {
    const filter = buildExpenseQuery(req.query);
    const expenses = await Expense.find(filter)
      .populate('paidBy', 'name')
      .populate('participants', 'name')
      .populate('customSplits.participantId', 'name')
      .sort({ date: -1 });
    res.json(expenses);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const validation = await validateExpenseBody(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    const expense = await Expense.create(validation.data);
    const populated = await Expense.findById(expense._id)
      .populate('paidBy', 'name')
      .populate('participants', 'name')
      .populate('customSplits.participantId', 'name');
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const existing = await Expense.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Expense not found' });

    const validation = await validateExpenseBody({ ...existing.toObject(), ...req.body, groupId: existing.groupId });
    if (validation.error) return res.status(400).json({ error: validation.error });

    const expense = await Expense.findByIdAndUpdate(req.params.id, validation.data, {
      new: true,
    })
      .populate('paidBy', 'name')
      .populate('participants', 'name')
      .populate('customSplits.participantId', 'name');
    res.json(expense);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const expense = await Expense.findByIdAndDelete(req.params.id);
    if (!expense) return res.status(404).json({ error: 'Expense not found' });
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
