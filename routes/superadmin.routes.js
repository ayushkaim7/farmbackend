// routes/superadmin.routes.js
const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Farm = require('../models/Farm');
const FarmOwner = require('../models/FarmOwner');
const FarmManager = require('../models/FarmManager');
const { authenticate, isSuperAdmin } = require('../middleware/auth.middleware');

// All routes require super admin authentication
router.use(authenticate, isSuperAdmin);

// ============ OWNERS ============

// Get all owners
router.get('/owners', async (req, res) => {
  try {
    const owners = await User.find({ role: 'owner' }).select('-password').sort({ createdAt: -1 });
    res.json({ success: true, data: owners });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get single owner with farm details + ownership
router.get('/owners/:ownerId', async (req, res) => {
  try {
    const owner = await User.findOne({ _id: req.params.ownerId, role: 'owner' }).select('-password');
    if (!owner) return res.status(404).json({ success: false, message: 'Owner not found' });

    const assignments = await FarmOwner.find({ ownerId: owner._id }).populate('farmId');

    res.json({
      success: true,
      data: {
        owner,
        farms: assignments.map(a => ({
          farm: a.farmId,
          ownershipPercentage: a.ownershipPercentage,
          investment: a.investment
        }))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create new owner
router.post('/owners', async (req, res) => {
  try {
    const { username, password, name } = req.body;

    const existingUser = await User.findOne({ username });
    if (existingUser) return res.status(400).json({ success: false, message: 'Username already exists' });

    const owner = new User({ username, password, name, role: 'owner' });
    await owner.save();

    res.status(201).json({
      success: true,
      message: 'Owner created successfully',
      data: { id: owner._id, username: owner.username, name: owner.name, role: owner.role }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update owner
router.put('/owners/:ownerId', async (req, res) => {
  try {
    const { name, username, isActive } = req.body;
    const owner = await User.findOne({ _id: req.params.ownerId, role: 'owner' });
    if (!owner) return res.status(404).json({ success: false, message: 'Owner not found' });

    if (name) owner.name = name;
    if (username) owner.username = username;
    if (typeof isActive === 'boolean') owner.isActive = isActive;

    await owner.save();

    res.json({
      success: true,
      message: 'Owner updated successfully',
      data: { id: owner._id, username: owner.username, name: owner.name, role: owner.role, isActive: owner.isActive }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete owner (soft delete)
router.delete('/owners/:ownerId', async (req, res) => {
  try {
    const owner = await User.findOne({ _id: req.params.ownerId, role: 'owner' });
    if (!owner) return res.status(404).json({ success: false, message: 'Owner not found' });

    owner.isActive = false;
    await owner.save();

    // Remove all farm ownership assignments
    await FarmOwner.deleteMany({ ownerId: owner._id });

    res.json({ success: true, message: 'Owner deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ MANAGERS ============

// Get all managers
router.get('/managers', async (req, res) => {
  try {
    const managers = await User.find({ role: 'manager' }).select('-password').sort({ createdAt: -1 });
    res.json({ success: true, data: managers });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create new manager
router.post('/managers', async (req, res) => {
  try {
    const { username, password, name } = req.body;

    const existingUser = await User.findOne({ username });
    if (existingUser) return res.status(400).json({ success: false, message: 'Username already exists' });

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

// Update manager
router.put('/managers/:managerId', async (req, res) => {
  try {
    const { name, username, isActive } = req.body;
    const manager = await User.findOne({ _id: req.params.managerId, role: 'manager' });
    if (!manager) return res.status(404).json({ success: false, message: 'Manager not found' });

    if (name) manager.name = name;
    if (username) manager.username = username;
    if (typeof isActive === 'boolean') manager.isActive = isActive;

    await manager.save();
    res.json({
      success: true,
      message: 'Manager updated successfully',
      data: { id: manager._id, username: manager.username, name: manager.name, isActive: manager.isActive }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete manager (soft delete)
router.delete('/managers/:managerId', async (req, res) => {
  try {
    const manager = await User.findOne({ _id: req.params.managerId, role: 'manager' });
    if (!manager) return res.status(404).json({ success: false, message: 'Manager not found' });

    manager.isActive = false;
    await manager.save();

    // Remove all farm assignments
    await FarmManager.deleteMany({ managerId: manager._id });

    res.json({ success: true, message: 'Manager deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ FARMS (only superadmin can CRUD farms) ============

// Create farm
router.post('/farms', async (req, res) => {
  try {
    const { farmName, location, area, description } = req.body;
    const farm = new Farm({ farmName, location, area, description });
    await farm.save();

    res.status(201).json({ success: true, message: 'Farm created successfully', data: farm });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get all farms with their owners and managers
router.get('/farms', async (req, res) => {
  try {
    const farms = await Farm.find().sort({ createdAt: -1 });

    const farmsWithDetails = await Promise.all(farms.map(async (farm) => {
      const ownerAssignments = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');
      const managerAssignments = await FarmManager.find({ farmId: farm._id }).populate('managerId', 'name username');

      return {
        ...farm.toObject(),
        owners: ownerAssignments.map(a => ({
          _id: a._id,
          owner: a.ownerId,
          ownershipPercentage: a.ownershipPercentage,
          investment: a.investment
        })),
        managers: managerAssignments.map(a => ({
          _id: a._id,
          manager: a.managerId
        }))
      };
    }));

    res.json({ success: true, data: farmsWithDetails });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update farm
router.put('/farms/:farmId', async (req, res) => {
  try {
    const { farmName, location, area, description, isActive } = req.body;
    const farm = await Farm.findById(req.params.farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found' });

    if (farmName) farm.farmName = farmName;
    if (location) farm.location = location;
    if (area !== undefined) farm.area = area;
    if (description !== undefined) farm.description = description;
    if (typeof isActive === 'boolean') farm.isActive = isActive;

    await farm.save();
    res.json({ success: true, message: 'Farm updated successfully', data: farm });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete farm (soft delete)
router.delete('/farms/:farmId', async (req, res) => {
  try {
    const farm = await Farm.findById(req.params.farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found' });

    farm.isActive = false;
    await farm.save();
    res.json({ success: true, message: 'Farm deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ FARM-OWNER ASSIGNMENT ============

// Assign an owner to a farm with ownership percentage
router.post('/farms/:farmId/assign-owner', async (req, res) => {
  try {
    const { ownerId, ownershipPercentage, investment } = req.body;

    const farm = await Farm.findById(req.params.farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found' });

    const owner = await User.findOne({ _id: ownerId, role: 'owner', isActive: true });
    if (!owner) return res.status(404).json({ success: false, message: 'Owner not found or inactive' });

    const existing = await FarmOwner.findOne({ farmId: farm._id, ownerId: owner._id });
    if (existing) return res.status(400).json({ success: false, message: 'Owner is already assigned to this farm' });

    // Check total ownership doesn't exceed 100%
    const currentAssignments = await FarmOwner.find({ farmId: farm._id });
    const currentTotal = currentAssignments.reduce((sum, a) => sum + a.ownershipPercentage, 0);
    if (currentTotal + ownershipPercentage > 100) {
      return res.status(400).json({
        success: false,
        message: `Cannot assign ${ownershipPercentage}%. Current total is ${currentTotal}%, only ${100 - currentTotal}% available.`
      });
    }

    const assignment = new FarmOwner({ farmId: farm._id, ownerId: owner._id, ownershipPercentage, investment: investment || 0 });
    await assignment.save();
    await assignment.populate('ownerId', 'name username');

    res.status(201).json({
      success: true,
      message: 'Owner assigned to farm successfully',
      data: { _id: assignment._id, owner: assignment.ownerId, ownershipPercentage: assignment.ownershipPercentage, investment: assignment.investment }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Update an owner's ownership/investment on a farm
router.put('/farms/:farmId/owner-assignment/:assignmentId', async (req, res) => {
  try {
    const { ownershipPercentage, investment } = req.body;

    const assignment = await FarmOwner.findById(req.params.assignmentId);
    if (!assignment || assignment.farmId.toString() !== req.params.farmId) {
      return res.status(404).json({ success: false, message: 'Assignment not found' });
    }

    if (ownershipPercentage !== undefined) {
      const otherAssignments = await FarmOwner.find({ farmId: req.params.farmId, _id: { $ne: assignment._id } });
      const othersTotal = otherAssignments.reduce((sum, a) => sum + a.ownershipPercentage, 0);
      if (othersTotal + ownershipPercentage > 100) {
        return res.status(400).json({
          success: false,
          message: `Cannot set ${ownershipPercentage}%. Other owners hold ${othersTotal}%, only ${100 - othersTotal}% available.`
        });
      }
      assignment.ownershipPercentage = ownershipPercentage;
    }

    if (investment !== undefined) assignment.investment = investment;

    await assignment.save();
    await assignment.populate('ownerId', 'name username');

    res.json({
      success: true,
      message: 'Assignment updated successfully',
      data: { _id: assignment._id, owner: assignment.ownerId, ownershipPercentage: assignment.ownershipPercentage, investment: assignment.investment }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Remove an owner from a farm
router.delete('/farms/:farmId/owner-assignment/:assignmentId', async (req, res) => {
  try {
    const assignment = await FarmOwner.findById(req.params.assignmentId);
    if (!assignment || assignment.farmId.toString() !== req.params.farmId) {
      return res.status(404).json({ success: false, message: 'Assignment not found' });
    }

    await assignment.deleteOne();
    res.json({ success: true, message: 'Owner removed from farm successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ FARM-MANAGER ASSIGNMENT ============

// Assign a manager to a farm
router.post('/farms/:farmId/assign-manager', async (req, res) => {
  try {
    const { managerId } = req.body;

    const farm = await Farm.findById(req.params.farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found' });

    const manager = await User.findOne({ _id: managerId, role: 'manager', isActive: true });
    if (!manager) return res.status(404).json({ success: false, message: 'Manager not found or inactive' });

    const existing = await FarmManager.findOne({ farmId: farm._id, managerId: manager._id });
    if (existing) return res.status(400).json({ success: false, message: 'Manager is already assigned to this farm' });

    const assignment = new FarmManager({ farmId: farm._id, managerId: manager._id });
    await assignment.save();
    await assignment.populate('managerId', 'name username');

    res.status(201).json({
      success: true,
      message: 'Manager assigned to farm successfully',
      data: { _id: assignment._id, manager: assignment.managerId }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Remove a manager from a farm
router.delete('/farms/:farmId/manager-assignment/:assignmentId', async (req, res) => {
  try {
    const assignment = await FarmManager.findById(req.params.assignmentId);
    if (!assignment || assignment.farmId.toString() !== req.params.farmId) {
      return res.status(404).json({ success: false, message: 'Assignment not found' });
    }

    await assignment.deleteOne();
    res.json({ success: true, message: 'Manager removed from farm successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ============ DASHBOARD ============

router.get('/dashboard/stats', async (req, res) => {
  try {
    const totalOwners = await User.countDocuments({ role: 'owner', isActive: true });
    const totalManagers = await User.countDocuments({ role: 'manager', isActive: true });
    const totalFarms = await Farm.countDocuments({ isActive: true });
    const totalOwnerAssignments = await FarmOwner.countDocuments();

    res.json({
      success: true,
      data: { totalOwners, totalManagers, totalFarms, totalOwnerAssignments }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
