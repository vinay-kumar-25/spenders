const express = require('express');
const Group = require('../models/Group');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const groups = await Group.find().sort({ createdDate: -1 });
    res.json(groups);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { groupName, description, createdDate } = req.body;
    if (!groupName?.trim()) {
      return res.status(400).json({ error: 'Group name is required' });
    }
    const group = await Group.create({
      groupName: groupName.trim(),
      description: description?.trim() || '',
      createdDate: createdDate ? new Date(createdDate) : new Date(),
    });
    res.status(201).json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const group = await Group.findById(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });
    res.json(group);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
