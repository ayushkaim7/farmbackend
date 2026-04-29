const mongoose = require('mongoose');

const labourWorkSchema = new mongoose.Schema({
  labourId: { type: mongoose.Schema.Types.ObjectId, ref: 'Labour', required: true },
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  date: { type: Date, required: true },
  leafPluckedKg: { type: Number, required: true, default: 0 },
  paymentPaid: { type: Number, default: 0 },
  notes: { type: String }
}, { timestamps: true });

labourWorkSchema.index({ labourId: 1, date: -1 });

module.exports = mongoose.model('LabourWork', labourWorkSchema);