const mongoose = require('mongoose');

const personalExpenditureSchema = new mongoose.Schema({
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: Date, required: true, default: Date.now },
  amount: { type: Number, required: true, min: 0 },
  description: { type: String, required: true },
  note: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('PersonalExpenditure', personalExpenditureSchema);
