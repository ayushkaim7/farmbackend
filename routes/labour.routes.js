// routes/labour.routes.js
const express = require('express');
const router = express.Router();
const Labour = require('../models/Labour');
const LabourWork = require('../models/LabourWork');
const { authenticate, hasOperationalAccess, verifyFarmAccessHelper } = require('../middleware/auth.middleware');

router.use(authenticate, hasOperationalAccess);

// Add new labour to a farm
router.post('/', async (req, res) => {
  try {
    const { farmId, username, name, address, contactNumber } = req.body;
    const check = await verifyFarmAccessHelper(req, farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const labour = new Labour({ farmId, username, name, address, contactNumber });
    await labour.save();

    res.status(201).json({ success: true, message: 'Labour added successfully', data: labour });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get all labours for a farm
router.get('/farm/:farmId', async (req, res) => {
  try {
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const labours = await Labour.find({ farmId: req.params.farmId }).sort({ createdAt: -1 });
    res.json({ success: true, data: labours });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get single labour with work history
router.get('/:labourId', async (req, res) => {
  try {
    const labour = await Labour.findById(req.params.labourId);
    if (!labour) return res.status(404).json({ success: false, message: 'Labour not found' });

    const check = await verifyFarmAccessHelper(req, labour.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const workHistory = await LabourWork.find({ labourId: labour._id }).sort({ date: -1 }).limit(30);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const weeklyWork = await LabourWork.aggregate([
      { $match: { labourId: labour._id, date: { $gte: sevenDaysAgo } } },
      { $group: { _id: null, totalLeafPlucked: { $sum: '$leafPluckedKg' }, totalPayment: { $sum: '$paymentPaid' } } }
    ]);

    res.json({
      success: true,
      data: { labour, workHistory, weeklyStats: weeklyWork[0] || { totalLeafPlucked: 0, totalPayment: 0 } }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update labour details
router.put('/:labourId', async (req, res) => {
  try {
    const { username, name, address, contactNumber, isActive } = req.body;
    const labour = await Labour.findById(req.params.labourId);
    if (!labour) return res.status(404).json({ success: false, message: 'Labour not found' });

    const check = await verifyFarmAccessHelper(req, labour.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    if (username !== undefined) labour.username = username;
    if (name) labour.name = name;
    if (address !== undefined) labour.address = address;
    if (contactNumber !== undefined) labour.contactNumber = contactNumber;
    if (typeof isActive === 'boolean') labour.isActive = isActive;

    await labour.save();
    res.json({ success: true, message: 'Labour updated successfully', data: labour });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete labour (soft delete)
router.delete('/:labourId', async (req, res) => {
  try {
    const labour = await Labour.findById(req.params.labourId);
    if (!labour) return res.status(404).json({ success: false, message: 'Labour not found' });

    const check = await verifyFarmAccessHelper(req, labour.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    labour.isActive = false;
    await labour.save();
    res.json({ success: true, message: 'Labour deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Record daily labour work
router.post('/work', async (req, res) => {
  try {
    const { labourId, farmId, date, leafPluckedKg, paymentPaid, notes } = req.body;
    const labour = await Labour.findById(labourId);
    if (!labour) return res.status(404).json({ success: false, message: 'Labour not found' });

    const check = await verifyFarmAccessHelper(req, labour.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const work = new LabourWork({
      labourId,
      farmId: labour.farmId,
      date: date || new Date(),
      leafPluckedKg: leafPluckedKg || 0,
      paymentPaid: paymentPaid || 0,
      notes
    });

    await work.save();
    res.status(201).json({ success: true, message: 'Work record added successfully', data: work });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update labour work record
router.put('/work/:workId', async (req, res) => {
  try {
    const { date, leafPluckedKg, paymentPaid, notes } = req.body;
    const work = await LabourWork.findById(req.params.workId);
    if (!work) return res.status(404).json({ success: false, message: 'Work record not found' });

    const check = await verifyFarmAccessHelper(req, work.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    if (date) work.date = date;
    if (leafPluckedKg !== undefined) work.leafPluckedKg = leafPluckedKg;
    if (paymentPaid !== undefined) work.paymentPaid = paymentPaid;
    if (notes !== undefined) work.notes = notes;

    await work.save();
    res.json({ success: true, message: 'Work record updated successfully', data: work });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get labour work history with date range
router.get('/work/farm/:farmId', async (req, res) => {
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

    const workRecords = await LabourWork.find(query).populate('labourId', 'name').sort({ date: -1 });
    res.json({ success: true, data: workRecords });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
