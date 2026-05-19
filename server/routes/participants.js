const express = require('express');
const Participant = require('../models/Participant');
const Expense = require('../models/Expense');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const { groupId } = req.query;
    if (!groupId) return res.status(400).json({ error: 'groupId is required' });
    const participants = await Participant.find({ groupId }).sort({ name: 1 });
    res.json(participants);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name, groupId } = req.body;
    if (!name?.trim() || !groupId) {
      return res.status(400).json({ error: 'name and groupId are required' });
    }
    const existing = await Participant.findOne({
      groupId,
      name: new RegExp(`^${escapeRegex(name.trim())}$`, 'i'),
    });
    if (existing) return res.status(400).json({ error: 'Participant already exists in this group' });

    const participant = await Participant.create({
      name: name.trim(),
      groupId,
    });
    res.status(201).json(participant);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });
    const current = await Participant.findById(req.params.id);
    if (!current) return res.status(404).json({ error: 'Participant not found' });

    const duplicate = await Participant.findOne({
      _id: { $ne: req.params.id },
      groupId: current.groupId,
      name: new RegExp(`^${escapeRegex(name.trim())}$`, 'i'),
    });
    if (duplicate) return res.status(400).json({ error: 'Participant already exists in this group' });

    const participant = await Participant.findByIdAndUpdate(
      req.params.id,
      { name: name.trim() },
      { new: true }
    );
    res.json(participant);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const participant = await Participant.findByIdAndDelete(req.params.id);
    if (!participant) return res.status(404).json({ error: 'Participant not found' });

    await Expense.deleteMany({
      $or: [{ paidBy: req.params.id }, { participants: req.params.id }],
    });

    res.json({ message: 'Participant deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
