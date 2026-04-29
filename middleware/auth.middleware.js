// middleware/auth.middleware.js
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const FarmOwner = require('../models/FarmOwner');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';

// Verify JWT token
exports.authenticate = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'Invalid authentication' });
    }

    req.user = {
      userId: user._id,
      username: user.username,
      role: user.role,
      name: user.name
    };

    next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};

// Check if user is super admin
exports.isSuperAdmin = (req, res, next) => {
  if (req.user.role !== 'superadmin') {
    return res.status(403).json({ success: false, message: 'Access denied. Super admin privileges required.' });
  }
  next();
};

// Check if user is owner
exports.isOwner = (req, res, next) => {
  if (req.user.role !== 'owner') {
    return res.status(403).json({ success: false, message: 'Access denied. Owner privileges required.' });
  }
  next();
};

// Check if user is manager
exports.isManager = (req, res, next) => {
  if (req.user.role !== 'manager') {
    return res.status(403).json({ success: false, message: 'Access denied. Manager privileges required.' });
  }
  next();
};

// Check if user is owner or super admin
exports.isOwnerOrAdmin = (req, res, next) => {
  if (req.user.role !== 'owner' && req.user.role !== 'superadmin') {
    return res.status(403).json({ success: false, message: 'Access denied. Owner or admin privileges required.' });
  }
  next();
};

// Check if user has operational access (owner, manager, or superadmin)
exports.hasOperationalAccess = (req, res, next) => {
  if (!['superadmin', 'owner', 'manager'].includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Access denied. Insufficient privileges.' });
  }
  next();
};

// Check if owner is assigned to a farm, or manager is assigned via their owner's farms
// Superadmin bypasses this check
exports.checkFarmAccess = async (req, res, next) => {
  try {
    const Farm = require('../models/Farm');
    const farmId = req.params.farmId || req.body.farmId;

    if (!farmId) {
      return res.status(400).json({ success: false, message: 'Farm ID required' });
    }

    const farm = await Farm.findById(farmId);
    if (!farm) {
      return res.status(404).json({ success: false, message: 'Farm not found' });
    }

    // Super admin can access all farms
    if (req.user.role === 'superadmin') {
      req.farm = farm;
      return next();
    }

    // Owner must be assigned to this farm via FarmOwner
    if (req.user.role === 'owner') {
      const assignment = await FarmOwner.findOne({ farmId: farm._id, ownerId: req.user.userId });
      if (!assignment) {
        return res.status(403).json({ success: false, message: 'Access denied. You are not assigned to this farm.' });
      }
      req.farm = farm;
      req.farmAssignment = assignment;
      return next();
    }

    // Manager: check if any owner who owns this farm has this manager assigned
    // For now, managers get access to farms they are assigned to via FarmManager (legacy)
    // or we check if the farm exists in their assigned list
    const FarmManager = require('../models/FarmManager');
    const managerAssignment = await FarmManager.findOne({ farmId: farm._id, managerId: req.user.userId });
    if (managerAssignment) {
      req.farm = farm;
      return next();
    }

    return res.status(403).json({ success: false, message: 'Access denied. You are not assigned to this farm.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error verifying farm access' });
  }
};

// Helper function to check farm access (non-middleware)
exports.verifyFarmAccessHelper = async (req, farmId) => {
  const Farm = require('../models/Farm');
  const farm = await Farm.findById(farmId);
  if (!farm) return { error: 'Farm not found', status: 404 };
  if (req.user.role === 'superadmin') return { farm };

  if (req.user.role === 'owner') {
    const assignment = await FarmOwner.findOne({ farmId: farm._id, ownerId: req.user.userId });
    if (!assignment) return { error: 'Access denied', status: 403 };
    return { farm };
  }

  if (req.user.role === 'manager') {
    const FarmManager = require('../models/FarmManager');
    const assignment = await FarmManager.findOne({ farmId: farm._id, managerId: req.user.userId });
    if (!assignment) return { error: 'Access denied', status: 403 };
    return { farm };
  }

  return { error: 'Access denied', status: 403 };
};

module.exports = exports;
