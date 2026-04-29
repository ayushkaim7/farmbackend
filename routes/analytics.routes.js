// routes/analytics.routes.js
const express = require('express');
const router = express.Router();
const Farm = require('../models/Farm');
const FarmOwner = require('../models/FarmOwner');
const FixedAsset = require('../models/FixedAsset');
const DailyExpenditure = require('../models/DailyExpenditure');
const LabourWork = require('../models/LabourWork');
const VendorDelivery = require('../models/VendorDelivery');
const { authenticate, hasOperationalAccess, verifyFarmAccessHelper } = require('../middleware/auth.middleware');

router.use(authenticate, hasOperationalAccess);

// Get comprehensive farm analytics and profit calculation with ownership distribution
router.get('/farm/:farmId/profit', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });
    const farm = check.farm;

    const dateQuery = {};
    if (startDate || endDate) {
      dateQuery.date = {};
      if (startDate) dateQuery.date.$gte = new Date(startDate);
      if (endDate) dateQuery.date.$lte = new Date(endDate);
    }

    // 1. Owner Investments (sum from all FarmOwners)
    const farmOwners = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');
    const totalOwnerInvestment = farmOwners.reduce((sum, fo) => sum + (fo.investment || 0), 0);

    // 2. Fixed Assets Total
    const fixedAssets = await FixedAsset.aggregate([
      { $match: { farmId: farm._id } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalFixedAssets = fixedAssets[0]?.total || 0;

    // 3. Daily Expenditure Total
    const dailyExpenditures = await DailyExpenditure.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalDailyExpenditure = dailyExpenditures[0]?.total || 0;

    // 4. Labour Payment Total
    const labourPayments = await LabourWork.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, total: { $sum: '$paymentPaid' } } }
    ]);
    const totalLabourPayment = labourPayments[0]?.total || 0;

    // 5. Total Income from Vendors
    const vendorIncome = await VendorDelivery.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, total: { $sum: '$paymentReceived' } } }
    ]);
    const totalIncome = vendorIncome[0]?.total || 0;

    // 6. Leaves stats
    const leavesDelivered = await VendorDelivery.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, total: { $sum: '$leavesDeliveredKg' } } }
    ]);
    const totalLeavesDelivered = leavesDelivered[0]?.total || 0;

    const leavesPlucked = await LabourWork.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, total: { $sum: '$leafPluckedKg' } } }
    ]);
    const totalLeavesPlucked = leavesPlucked[0]?.total || 0;

    const totalExpenditure = totalFixedAssets + totalDailyExpenditure + totalLabourPayment + totalOwnerInvestment;
    const profit = totalIncome - totalExpenditure;
    const profitMargin = totalIncome > 0 ? ((profit / totalIncome) * 100).toFixed(2) : 0;

    // Profit distribution by ownership percentage
    const profitDistribution = farmOwners.map(fo => ({
      owner: {
        id: fo.ownerId._id,
        name: fo.ownerId.name,
        username: fo.ownerId.username
      },
      ownershipPercentage: fo.ownershipPercentage,
      investment: fo.investment || 0,
      profitShare: parseFloat(((profit * fo.ownershipPercentage) / 100).toFixed(2))
    }));

    res.json({
      success: true,
      data: {
        farm: { id: farm._id, name: farm.farmName, location: farm.location },
        period: { startDate: startDate || 'All time', endDate: endDate || 'Present' },
        owners: farmOwners.map(fo => ({
          name: fo.ownerId.name,
          username: fo.ownerId.username,
          ownershipPercentage: fo.ownershipPercentage,
          investment: fo.investment || 0
        })),
        investment: {
          ownerInvestments: totalOwnerInvestment,
          fixedAssets: totalFixedAssets,
          total: totalOwnerInvestment + totalFixedAssets
        },
        expenditure: {
          fixedAssets: totalFixedAssets,
          dailyExpenditure: totalDailyExpenditure,
          labourPayment: totalLabourPayment,
          ownerInvestments: totalOwnerInvestment,
          total: totalExpenditure
        },
        income: { vendorPayments: totalIncome, total: totalIncome },
        leaves: {
          pluckedByLabour: totalLeavesPlucked,
          deliveredToVendors: totalLeavesDelivered,
          difference: totalLeavesPlucked - totalLeavesDelivered
        },
        profit: { amount: profit, margin: profitMargin + '%', status: profit >= 0 ? 'Profit' : 'Loss' },
        profitDistribution
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get farm summary dashboard
router.get('/farm/:farmId/dashboard', async (req, res) => {
  try {
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });
    const farm = check.farm;

    const now = new Date();
    const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const dateQuery = { date: { $gte: firstDayOfMonth } };

    const Labour = require('../models/Labour');
    const totalLabour = await Labour.countDocuments({ farmId: farm._id, isActive: true });
    const monthlyLabourWork = await LabourWork.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, totalLeaves: { $sum: '$leafPluckedKg' }, totalPayment: { $sum: '$paymentPaid' } } }
    ]);

    const Vendor = require('../models/Vendor');
    const totalVendors = await Vendor.countDocuments({ farmId: farm._id, isActive: true });
    const monthlyVendorDelivery = await VendorDelivery.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, totalLeaves: { $sum: '$leavesDeliveredKg' }, totalIncome: { $sum: '$paymentReceived' } } }
    ]);

    const monthlyExpenditure = await DailyExpenditure.aggregate([
      { $match: { farmId: farm._id, ...dateQuery } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    // Owner info
    const farmOwners = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');

    res.json({
      success: true,
      data: {
        farm: { id: farm._id, name: farm.farmName, location: farm.location },
        owners: farmOwners.map(fo => ({
          name: fo.ownerId.name,
          ownershipPercentage: fo.ownershipPercentage,
          investment: fo.investment || 0
        })),
        currentMonth: {
          labour: {
            count: totalLabour,
            leavesPlucked: monthlyLabourWork[0]?.totalLeaves || 0,
            paymentPaid: monthlyLabourWork[0]?.totalPayment || 0
          },
          vendors: {
            count: totalVendors,
            leavesDelivered: monthlyVendorDelivery[0]?.totalLeaves || 0,
            incomeReceived: monthlyVendorDelivery[0]?.totalIncome || 0
          },
          expenditure: monthlyExpenditure[0]?.total || 0,
          income: monthlyVendorDelivery[0]?.totalIncome || 0,
          profit: (monthlyVendorDelivery[0]?.totalIncome || 0) -
                  (monthlyExpenditure[0]?.total || 0) -
                  (monthlyLabourWork[0]?.totalPayment || 0)
        }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get monthly trends (last 6 months)
router.get('/farm/:farmId/trends', async (req, res) => {
  try {
    const check = await verifyFarmAccessHelper(req, req.params.farmId);
    if (check.error) return res.status(check.status).json({ success: false, message: check.error });
    const farm = check.farm;

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const incomeTrends = await VendorDelivery.aggregate([
      { $match: { farmId: farm._id, date: { $gte: sixMonthsAgo } } },
      { $group: { _id: { year: { $year: '$date' }, month: { $month: '$date' } }, totalIncome: { $sum: '$paymentReceived' }, totalLeaves: { $sum: '$leavesDeliveredKg' } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    const expenditureTrends = await DailyExpenditure.aggregate([
      { $match: { farmId: farm._id, date: { $gte: sixMonthsAgo } } },
      { $group: { _id: { year: { $year: '$date' }, month: { $month: '$date' } }, totalExpenditure: { $sum: '$amount' } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    res.json({ success: true, data: { income: incomeTrends, expenditure: expenditureTrends } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get all farms profit summary with ownership distribution (Super Admin only)
router.get('/all-farms/profit', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'superadmin') {
      return res.status(403).json({ success: false, message: 'Access denied. Super admin only.' });
    }

    const { startDate, endDate } = req.query;
    const dateQuery = {};
    if (startDate || endDate) {
      dateQuery.date = {};
      if (startDate) dateQuery.date.$gte = new Date(startDate);
      if (endDate) dateQuery.date.$lte = new Date(endDate);
    }

    const farms = await Farm.find({ isActive: true });

    const profitSummary = await Promise.all(farms.map(async (farm) => {
      const farmOwners = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');
      const totalOwnerInvestment = farmOwners.reduce((sum, fo) => sum + (fo.investment || 0), 0);

      const vendorIncome = await VendorDelivery.aggregate([
        { $match: { farmId: farm._id, ...dateQuery } },
        { $group: { _id: null, total: { $sum: '$paymentReceived' } } }
      ]);

      const dailyExp = await DailyExpenditure.aggregate([
        { $match: { farmId: farm._id, ...dateQuery } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]);

      const labourExp = await LabourWork.aggregate([
        { $match: { farmId: farm._id, ...dateQuery } },
        { $group: { _id: null, total: { $sum: '$paymentPaid' } } }
      ]);

      const fixedAssetsAgg = await FixedAsset.aggregate([
        { $match: { farmId: farm._id } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]);

      const income = vendorIncome[0]?.total || 0;
      const expenditure = (dailyExp[0]?.total || 0) + (labourExp[0]?.total || 0) + (fixedAssetsAgg[0]?.total || 0) + totalOwnerInvestment;
      const profit = income - expenditure;

      const distribution = farmOwners.map(fo => ({
        owner: { id: fo.ownerId._id, name: fo.ownerId.name, username: fo.ownerId.username },
        ownershipPercentage: fo.ownershipPercentage,
        investment: fo.investment || 0,
        profitShare: parseFloat(((profit * fo.ownershipPercentage) / 100).toFixed(2))
      }));

      return {
        farmId: farm._id,
        farmName: farm.farmName,
        location: farm.location,
        owners: farmOwners.map(fo => ({ name: fo.ownerId.name, ownershipPercentage: fo.ownershipPercentage })),
        income,
        expenditure,
        profit,
        profitDistribution: distribution
      };
    }));

    res.json({ success: true, data: profitSummary });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
