// routes/expenditure.routes.js
const express = require('express');
const router = express.Router();
const FixedAsset = require('../models/FixedAsset');
const DailyExpenditure = require('../models/DailyExpenditure');
const PersonalExpenditure = require('../models/PersonalExpenditure');
const FarmOwner = require('../models/FarmOwner');
const { authenticate, hasOperationalAccess, verifyFarmAccessHelper } = require('../middleware/auth.middleware');

router.use(authenticate, hasOperationalAccess);

// ============ FIXED ASSETS ============

router.post('/fixed-assets', async (req, res) => {
  try {
    const { farmId, assetName, amount, purchaseDate, description } = req.body;
    const check = await verifyFarmAccessHelper(req, farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const asset = new FixedAsset({ farmId, assetName, amount, purchaseDate: purchaseDate || new Date(), description });
    await asset.save();
    res.status(201).json({ success: true, message: 'Fixed asset added successfully', data: asset });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/fixed-assets/farm/:farmId', async (req, res) => {
  try {
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const assets = await FixedAsset.find({ farmId: req.params.farmId }).sort({ purchaseDate: -1 });
    const total = assets.reduce((sum, asset) => sum + asset.amount, 0);
    res.json({ success: true, data: { assets, totalValue: total } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/fixed-assets/:assetId', async (req, res) => {
  try {
    const { assetName, amount, purchaseDate, description } = req.body;
    const asset = await FixedAsset.findById(req.params.assetId);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    const check = await verifyFarmAccessHelper(req, asset.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    if (assetName) asset.assetName = assetName;
    if (amount !== undefined) asset.amount = amount;
    if (purchaseDate) asset.purchaseDate = purchaseDate;
    if (description !== undefined) asset.description = description;

    await asset.save();
    res.json({ success: true, message: 'Asset updated successfully', data: asset });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/fixed-assets/:assetId', async (req, res) => {
  try {
    const asset = await FixedAsset.findById(req.params.assetId);
    if (!asset) return res.status(404).json({ success: false, message: 'Asset not found' });

    const check = await verifyFarmAccessHelper(req, asset.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    await asset.deleteOne();
    res.json({ success: true, message: 'Asset deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ DAILY EXPENDITURE ============

router.post('/daily', async (req, res) => {
  try {
    const { farmId, date, category, amount, description, receiptNumber } = req.body;
    const check = await verifyFarmAccessHelper(req, farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const expenditure = new DailyExpenditure({ farmId, date: date || new Date(), category, amount, description, receiptNumber });
    await expenditure.save();
    res.status(201).json({ success: true, message: 'Daily expenditure added successfully', data: expenditure });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/daily/farm/:farmId', async (req, res) => {
  try {
    const { startDate, endDate, category } = req.query;
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const query = { farmId: req.params.farmId };
    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }
    if (category) query.category = category;

    const expenditures = await DailyExpenditure.find(query).sort({ date: -1 });
    const total = expenditures.reduce((sum, exp) => sum + exp.amount, 0);

    const byCategory = await DailyExpenditure.aggregate([
      { $match: query },
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } }
    ]);

    res.json({ success: true, data: { expenditures, total, byCategory } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/daily/:expenditureId', async (req, res) => {
  try {
    const { date, category, amount, description, receiptNumber } = req.body;
    const expenditure = await DailyExpenditure.findById(req.params.expenditureId);
    if (!expenditure) return res.status(404).json({ success: false, message: 'Expenditure not found' });

    const check = await verifyFarmAccessHelper(req, expenditure.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    if (date) expenditure.date = date;
    if (category) expenditure.category = category;
    if (amount !== undefined) expenditure.amount = amount;
    if (description !== undefined) expenditure.description = description;
    if (receiptNumber !== undefined) expenditure.receiptNumber = receiptNumber;

    await expenditure.save();
    res.json({ success: true, message: 'Expenditure updated successfully', data: expenditure });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/daily/:expenditureId', async (req, res) => {
  try {
    const expenditure = await DailyExpenditure.findById(req.params.expenditureId);
    if (!expenditure) return res.status(404).json({ success: false, message: 'Expenditure not found' });

    const check = await verifyFarmAccessHelper(req, expenditure.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    await expenditure.deleteOne();
    res.json({ success: true, message: 'Expenditure deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ PERSONAL EXPENDITURE (Owner only) ============

// Add personal expenditure (only owners can add their own)
router.post('/personal', async (req, res) => {
  try {
    if (req.user.role !== 'owner' && req.user.role !== 'superadmin') {
      return res.status(403).json({ success: false, message: 'Only owners can add personal expenditure.' });
    }

    const { farmId, date, amount, description, note } = req.body;
    const check = await verifyFarmAccessHelper(req, farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    // Determine which owner this belongs to
    let ownerId = req.user.userId;
    if (req.user.role === 'superadmin' && req.body.ownerId) {
      ownerId = req.body.ownerId;
    }

    // Verify the owner is actually assigned to this farm
    if (req.user.role === 'owner') {
      const assignment = await FarmOwner.findOne({ farmId, ownerId: req.user.userId });
      if (!assignment) {
        return res.status(403).json({ success: false, message: 'You are not an owner of this farm.' });
      }
    }

    const record = new PersonalExpenditure({
      farmId,
      ownerId,
      date: date || new Date(),
      amount: Number(amount),
      description,
      note: note || ''
    });
    await record.save();
    res.status(201).json({ success: true, message: 'Personal expenditure added successfully', data: record });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get personal expenditures for a farm (owner sees only their own; superadmin sees all)
router.get('/personal/farm/:farmId', async (req, res) => {
  try {
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const { startDate, endDate } = req.query;
    const query = { farmId: req.params.farmId };

    // Owners can only see their own personal expenditures
    if (req.user.role === 'owner') {
      query.ownerId = req.user.userId;
    }

    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const records = await PersonalExpenditure.find(query)
      .populate('ownerId', 'name username')
      .sort({ date: -1 });

    const total = records.reduce((sum, r) => sum + r.amount, 0);
    res.json({ success: true, data: { records, total } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update personal expenditure (owner can only update their own records)
router.put('/personal/:id', async (req, res) => {
  try {
    const record = await PersonalExpenditure.findById(req.params.id);
    if (!record) return res.status(404).json({ success: false, message: 'Record not found' });

    // Owners can only edit their own records
    if (req.user.role === 'owner' && record.ownerId.toString() !== req.user.userId.toString()) {
      return res.status(403).json({ success: false, message: 'You can only edit your own personal expenditures.' });
    }

    const check = await verifyFarmAccessHelper(req, record.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const { date, amount, description, note } = req.body;
    if (date) record.date = date;
    if (amount !== undefined) record.amount = Number(amount);
    if (description) record.description = description;
    if (note !== undefined) record.note = note;

    await record.save();
    res.json({ success: true, message: 'Personal expenditure updated successfully', data: record });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete personal expenditure (owner can only delete their own records)
router.delete('/personal/:id', async (req, res) => {
  try {
    const record = await PersonalExpenditure.findById(req.params.id);
    if (!record) return res.status(404).json({ success: false, message: 'Record not found' });

    if (req.user.role === 'owner' && record.ownerId.toString() !== req.user.userId.toString()) {
      return res.status(403).json({ success: false, message: 'You can only delete your own personal expenditures.' });
    }

    const check = await verifyFarmAccessHelper(req, record.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    await record.deleteOne();
    res.json({ success: true, message: 'Personal expenditure deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
