const mongoose = require('mongoose');

const dailyExpenditureSchema = new mongoose.Schema({
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  date: { type: Date, required: true, default: Date.now },
  category: { type: String, required: true }, // e.g., fertilizer, electricity, maintenance
  amount: { type: Number, required: true },
  description: { type: String },
  receiptNumber: { type: String }
}, { timestamps: true });

module.exports = mongoose.model('DailyExpenditure', dailyExpenditureSchema);
