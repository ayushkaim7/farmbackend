const mongoose = require('mongoose');

const farmOwnerSchema = new mongoose.Schema({
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  ownershipPercentage: { type: Number, required: true, min: 0, max: 100 },
  investment: { type: Number, default: 0 }
}, { timestamps: true });

// One owner can only be assigned once per farm
farmOwnerSchema.index({ farmId: 1, ownerId: 1 }, { unique: true });

module.exports = mongoose.model('FarmOwner', farmOwnerSchema);
