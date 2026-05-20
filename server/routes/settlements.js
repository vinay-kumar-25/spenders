const express = require('express');
const Participant = require('../models/Participant');
const Expense = require('../models/Expense');
const { buildBalances, buildLedger, computeSettlement } = require('../utils/settlement');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const { groupId } = req.query;
    if (!groupId) return res.status(400).json({ error: 'groupId is required' });

    const participants = await Participant.find({ groupId });
    const expenses = await Expense.find({ groupId })
      .populate('paidBy')
      .populate('participants')
      .populate('customSplits.participantId')
      .sort({ date: -1 });

    const rawBalances = buildBalances(participants, expenses);
    const ledger = buildLedger(participants, expenses);
    const { balances, transactions } = computeSettlement(rawBalances, ledger);

    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const pendingCount = transactions.length;

    res.json({
      groupId,
      totalExpenses,
      participantCount: participants.length,
      balances,
      transactions,
      pendingSettlements: pendingCount,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
