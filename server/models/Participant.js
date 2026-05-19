const mongoose = require('mongoose');

const participantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
  },
  { timestamps: true }
);

participantSchema.index({ groupId: 1, name: 1 });

module.exports = mongoose.model('Participant', participantSchema);
