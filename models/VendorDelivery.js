const mongoose = require('mongoose');

const vendorDeliverySchema = new mongoose.Schema({
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
  farmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Farm', required: true },
  date: { type: Date, required: true },
  leavesDeliveredKg: { type: Number, required: true },
  paymentReceived: { type: Number, default: 0 },
  ratePerKg: { type: Number },
  paymentMode: { type: String, enum: ['cash', 'online', 'neft', 'upi', 'cheque', 'other'], default: 'cash' },
  invoiceNumber: { type: String },
  notes: { type: String }
}, { timestamps: true });

vendorDeliverySchema.index({ vendorId: 1, date: -1 });

module.exports = mongoose.model('VendorDelivery', vendorDeliverySchema);