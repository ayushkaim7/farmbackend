// routes/manager.routes.js
const express = require('express');
const router = express.Router();
const Farm = require('../models/Farm');
const FarmOwner = require('../models/FarmOwner');
const FarmManager = require('../models/FarmManager');
const { authenticate, hasOperationalAccess } = require('../middleware/auth.middleware');

router.use(authenticate, hasOperationalAccess);

// Get all farms the user has access to
router.get('/farms', async (req, res) => {
  try {
    if (req.user.role === 'superadmin') {
      const farms = await Farm.find().sort({ createdAt: -1 });
      const farmsWithDetails = await Promise.all(farms.map(async (farm) => {
        const owners = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');
        return {
          ...farm.toObject(),
          owners: owners.map(a => ({ name: a.ownerId.name, ownershipPercentage: a.ownershipPercentage, investment: a.investment }))
        };
      }));
      return res.json({ success: true, data: farmsWithDetails });
    }

    if (req.user.role === 'owner') {
      const assignments = await FarmOwner.find({ ownerId: req.user.userId }).populate('farmId');
      const farms = assignments
        .filter(a => a.farmId && a.farmId.isActive)
        .map(a => ({
          ...a.farmId.toObject(),
          myOwnership: a.ownershipPercentage,
          myInvestment: a.investment
        }));
      return res.json({ success: true, data: farms });
    }

    // Manager: find farms they are assigned to
    if (req.user.role === 'manager') {
      const assignments = await FarmManager.find({ managerId: req.user.userId }).populate('farmId');
      const farms = assignments
        .filter(a => a.farmId && a.farmId.isActive)
        .map(a => a.farmId.toObject());
      return res.json({ success: true, data: farms });
    }

    res.json({ success: true, data: [] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get single farm details
router.get('/farms/:farmId', async (req, res) => {
  try {
    const farm = await Farm.findById(req.params.farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found' });

    // Check access
    if (req.user.role === 'owner') {
      const assignment = await FarmOwner.findOne({ farmId: farm._id, ownerId: req.user.userId });
      if (!assignment) return res.status(403).json({ success: false, message: 'Access denied' });
    } else if (req.user.role === 'manager') {
      const assignment = await FarmManager.findOne({ farmId: farm._id, managerId: req.user.userId });
      if (!assignment) return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const owners = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');
    const managers = await FarmManager.find({ farmId: farm._id }).populate('managerId', 'name username');

    res.json({
      success: true,
      data: {
        ...farm.toObject(),
        owners: owners.map(a => ({
          owner: a.ownerId,
          ownershipPercentage: a.ownershipPercentage,
          investment: a.investment
        })),
        managers: managers.map(a => ({ manager: a.managerId }))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
