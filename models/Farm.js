const mongoose = require('mongoose');

const farmSchema = new mongoose.Schema({
  farmName: { type: String, required: true },
  location: { type: String, required: true },
  area: { type: Number }, // in acres or hectares
  description: { type: String },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('Farm', farmSchema);
