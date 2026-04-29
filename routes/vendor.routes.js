// routes/vendor.routes.js
const express = require('express');
const router = express.Router();
const Vendor = require('../models/Vendor');
const VendorDelivery = require('../models/VendorDelivery');
const { authenticate, hasOperationalAccess, verifyFarmAccessHelper } = require('../middleware/auth.middleware');

router.use(authenticate, hasOperationalAccess);

// Add new vendor to a farm
router.post('/', async (req, res) => {
  try {
    const { farmId, name, contactPerson, contactNumber, address, username } = req.body;
    const check = await verifyFarmAccessHelper(req, farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const vendor = new Vendor({ farmId, name, contactPerson, contactNumber, address, username });
    await vendor.save();
    res.status(201).json({ success: true, message: 'Vendor added successfully', data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get all vendors for a farm
router.get('/farm/:farmId', async (req, res) => {
  try {
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const vendors = await Vendor.find({ farmId: req.params.farmId }).sort({ createdAt: -1 });
    res.json({ success: true, data: vendors });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get single vendor with delivery history
router.get('/:vendorId', async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.vendorId);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    const check = await verifyFarmAccessHelper(req, vendor.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const deliveryHistory = await VendorDelivery.find({ vendorId: vendor._id }).sort({ date: -1 }).limit(30);

    const totals = await VendorDelivery.aggregate([
      { $match: { vendorId: vendor._id } },
      { $group: { _id: null, totalLeavesDelivered: { $sum: '$leavesDeliveredKg' }, totalPaymentReceived: { $sum: '$paymentReceived' } } }
    ]);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const weeklyTotals = await VendorDelivery.aggregate([
      { $match: { vendorId: vendor._id, date: { $gte: sevenDaysAgo } } },
      { $group: { _id: null, weeklyLeavesDelivered: { $sum: '$leavesDeliveredKg' }, weeklyPayment: { $sum: '$paymentReceived' } } }
    ]);

    res.json({
      success: true,
      data: {
        vendor,
        deliveryHistory,
        totalStats: totals[0] || { totalLeavesDelivered: 0, totalPaymentReceived: 0 },
        weeklyStats: weeklyTotals[0] || { weeklyLeavesDelivered: 0, weeklyPayment: 0 }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update vendor
router.put('/:vendorId', async (req, res) => {
  try {
    const { name, contactPerson, contactNumber, address, username, isActive } = req.body;
    const vendor = await Vendor.findById(req.params.vendorId);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    const check = await verifyFarmAccessHelper(req, vendor.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    if (name) vendor.name = name;
    if (contactPerson !== undefined) vendor.contactPerson = contactPerson;
    if (contactNumber !== undefined) vendor.contactNumber = contactNumber;
    if (address !== undefined) vendor.address = address;
    if (username !== undefined) vendor.username = username;
    if (typeof isActive === 'boolean') vendor.isActive = isActive;

    await vendor.save();
    res.json({ success: true, message: 'Vendor updated successfully', data: vendor });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete vendor (soft delete)
router.delete('/:vendorId', async (req, res) => {
  try {
    const vendor = await Vendor.findById(req.params.vendorId);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    const check = await verifyFarmAccessHelper(req, vendor.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    vendor.isActive = false;
    await vendor.save();
    res.json({ success: true, message: 'Vendor deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Record vendor delivery (with paymentMode)
router.post('/delivery', async (req, res) => {
  try {
    const { vendorId, farmId, date, leavesDeliveredKg, paymentReceived, ratePerKg, paymentMode, invoiceNumber, notes } = req.body;
    const vendor = await Vendor.findById(vendorId);
    if (!vendor) return res.status(404).json({ success: false, message: 'Vendor not found' });

    const check = await verifyFarmAccessHelper(req, vendor.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const delivery = new VendorDelivery({
      vendorId,
      farmId: vendor.farmId,
      date: date || new Date(),
      leavesDeliveredKg: leavesDeliveredKg || 0,
      paymentReceived: paymentReceived || 0,
      ratePerKg,
      paymentMode: paymentMode || 'cash',
      invoiceNumber,
      notes
    });

    await delivery.save();
    res.status(201).json({ success: true, message: 'Delivery record added successfully', data: delivery });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update vendor delivery
router.put('/delivery/:deliveryId', async (req, res) => {
  try {
    const { date, leavesDeliveredKg, paymentReceived, ratePerKg, paymentMode, invoiceNumber, notes } = req.body;
    const delivery = await VendorDelivery.findById(req.params.deliveryId);
    if (!delivery) return res.status(404).json({ success: false, message: 'Delivery record not found' });

    const check = await verifyFarmAccessHelper(req, delivery.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    if (date) delivery.date = date;
    if (leavesDeliveredKg !== undefined) delivery.leavesDeliveredKg = leavesDeliveredKg;
    if (paymentReceived !== undefined) delivery.paymentReceived = paymentReceived;
    if (ratePerKg !== undefined) delivery.ratePerKg = ratePerKg;
    if (paymentMode) delivery.paymentMode = paymentMode;
    if (invoiceNumber !== undefined) delivery.invoiceNumber = invoiceNumber;
    if (notes !== undefined) delivery.notes = notes;

    await delivery.save();
    res.json({ success: true, message: 'Delivery record updated successfully', data: delivery });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get deliveries for a farm
router.get('/delivery/farm/:farmId', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const query = { farmId: req.params.farmId };
    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const deliveries = await VendorDelivery.find(query).populate('vendorId', 'name').sort({ date: -1 });
    res.json({ success: true, data: deliveries });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
