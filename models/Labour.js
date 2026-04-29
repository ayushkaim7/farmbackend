const mongoose = require('mongoose');

const labourSchema = new mongoose.Schema({
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  username: { type: String },
  name: { type: String, required: true },
  address: { type: String },
  contactNumber: { type: String },
  dateJoined: { type: Date, default: Date.now },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('Labour', labourSchema);