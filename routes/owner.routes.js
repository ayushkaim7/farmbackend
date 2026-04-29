// routes/owner.routes.js
// Owner can manage vendors, labourers, and managers on their farms
const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Farm = require('../models/Farm');
const FarmOwner = require('../models/FarmOwner');
const FarmManager = require('../models/FarmManager');
const { authenticate, isOwner } = require('../middleware/auth.middleware');

router.use(authenticate, isOwner);

// Helper: check owner has access to farm
async function verifyOwnerFarmAccess(ownerId, farmId) {
  const farm = await Farm.findById(farmId);
  if (!farm) return { error: 'Farm not found', status: 404 };
  const assignment = await FarmOwner.findOne({ farmId: farm._id, ownerId });
  if (!assignment) return { error: 'Access denied. You do not own this farm.', status: 403 };
  return { farm, assignment };
}

// ============ MANAGER MANAGEMENT (by owner) ============

// Create a new manager
router.post('/managers', async (req, res) => {
  try {
    const { username, password, name } = req.body;

    const existing = await User.findOne({ username });
    if (existing) return res.status(400).json({ success: false, message: 'Username already exists' });

    const manager = new User({ username, password, name, role: 'manager' });
    await manager.save();

    res.status(201).json({
      success: true,
      message: 'Manager created successfully',
      data: { id: manager._id, username: manager.username, name: manager.name, role: manager.role }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get all managers
router.get('/managers', async (req, res) => {
  try {
    const managers = await User.find({ role: 'manager', isActive: true }).select('-password').sort({ createdAt: -1 });
    res.json({ success: true, data: managers });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Assign a manager to one of owner's farms
router.post('/farms/:farmId/assign-manager', async (req, res) => {
  try {
    const { managerId } = req.body;

    const check = await verifyOwnerFarmAccess(req.user.userId, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const manager = await User.findOne({ _id: managerId, role: 'manager', isActive: true });
    if (!manager) return res.status(404).json({ success: false, message: 'Manager not found or inactive' });

    const existing = await FarmManager.findOne({ farmId: check.farm._id, managerId: manager._id });
    if (existing) return res.status(400).json({ success: false, message: 'Manager is already assigned to this farm' });

    const assignment = new FarmManager({ farmId: check.farm._id, managerId: manager._id });
    await assignment.save();
    await assignment.populate('managerId', 'name username');

    res.status(201).json({
      success: true,
      message: 'Manager assigned to farm',
      data: { _id: assignment._id, manager: assignment.managerId }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Remove a manager from owner's farm
router.delete('/farms/:farmId/manager-assignment/:assignmentId', async (req, res) => {
  try {
    const check = await verifyOwnerFarmAccess(req.user.userId, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const assignment = await FarmManager.findById(req.params.assignmentId);
    if (!assignment || assignment.farmId.toString() !== req.params.farmId) {
      return res.status(404).json({ success: false, message: 'Assignment not found' });
    }

    await assignment.deleteOne();
    res.json({ success: true, message: 'Manager removed from farm' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get managers assigned to a farm
router.get('/farms/:farmId/managers', async (req, res) => {
  try {
    const check = await verifyOwnerFarmAccess(req.user.userId, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });

    const assignments = await FarmManager.find({ farmId: req.params.farmId }).populate('managerId', 'name username');
    res.json({
      success: true,
      data: assignments.map(a => ({ _id: a._id, manager: a.managerId }))
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ OWNER DASHBOARD ============

// Get owner's farms with full details
router.get('/my-farms', async (req, res) => {
  try {
    const assignments = await FarmOwner.find({ ownerId: req.user.userId }).populate('farmId');

    const farms = await Promise.all(
      assignments
        .filter(a => a.farmId && a.farmId.isActive)
        .map(async (a) => {
          // Get all owners for this farm
          const allOwners = await FarmOwner.find({ farmId: a.farmId._id }).populate('ownerId', 'name username');
          // Get all managers
          const farmManagers = await FarmManager.find({ farmId: a.farmId._id }).populate('managerId', 'name username');

          return {
            ...a.farmId.toObject(),
            myOwnership: a.ownershipPercentage,
            myInvestment: a.investment,
            owners: allOwners.map(o => ({
              _id: o._id,
              name: o.ownerId.name,
              username: o.ownerId.username,
              ownershipPercentage: o.ownershipPercentage,
              investment: o.investment,
              isMe: o.ownerId._id.toString() === req.user.userId.toString()
            })),
            managers: farmManagers.map(m => ({
              _id: m._id,
              name: m.managerId.name,
              username: m.managerId.username
            }))
          };
        })
    );

    res.json({ success: true, data: farms });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
