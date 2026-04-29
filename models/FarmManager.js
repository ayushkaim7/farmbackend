const mongoose = require('mongoose');

const farmManagerSchema = new mongoose.Schema({
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

// One manager can only be assigned once per farm
farmManagerSchema.index({ farmId: 1, managerId: 1 }, { unique: true });

module.exports = mongoose.model('FarmManager', farmManagerSchema);
