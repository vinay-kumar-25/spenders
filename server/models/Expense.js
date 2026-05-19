const mongoose = require('mongoose');

const customSplitSchema = new mongoose.Schema(
  {
    participantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Participant', required: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
  {
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    title: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    date: { type: Date, required: true },
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Participant', required: true },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Participant', required: true }],
    splitType: { type: String, enum: ['equal', 'custom'], default: 'equal' },
    customSplits: [customSplitSchema],
    notes: { type: String, trim: true, default: '' },
    category: { type: String, trim: true, default: 'General' },
  },
  { timestamps: true }
);

expenseSchema.index({ groupId: 1, date: -1 });

module.exports = mongoose.model('Expense', expenseSchema);
