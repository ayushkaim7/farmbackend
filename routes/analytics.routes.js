// routes/analytics.routes.js
const express = require('express');
const router = express.Router();
const Farm = require('../models/Farm');
const FarmOwner = require('../models/FarmOwner');
const FixedAsset = require('../models/FixedAsset');
const DailyExpenditure = require('../models/DailyExpenditure');
const LabourWork = require('../models/LabourWork');
const VendorDelivery = require('../models/VendorDelivery');
const PersonalExpenditure = require('../models/PersonalExpenditure');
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

    // 7. Personal Expenditures per owner (date-filtered)
    const personalExpQuery = { farmId: farm._id, ...dateQuery };
    const personalExpenditures = await PersonalExpenditure.find(personalExpQuery)
      .populate('ownerId', 'name username');

    // Build a map: ownerId => total personal expenditure
    const personalExpByOwner = {};
    for (const pe of personalExpenditures) {
      const ownerKey = pe.ownerId._id.toString();
      personalExpByOwner[ownerKey] = (personalExpByOwner[ownerKey] || 0) + pe.amount;
    }
    const totalPersonalExpenditure = Object.values(personalExpByOwner).reduce((s, v) => s + v, 0);

    // ── Profit Calculation ──
    // Step 1: Farm-level expenses (fixed assets, daily, labour, owner investments)
    const totalFarmExpenditure = totalFixedAssets + totalDailyExpenditure + totalLabourPayment + totalOwnerInvestment;

    // Step 2: Gross profit before personal expenditure reimbursements
    const grossProfit = totalIncome - totalFarmExpenditure;

    // Step 3: Distributable profit = gross profit minus all personal expenditures
    // (personal expenditures are paid out first from gross profit)
    const distributableProfit = grossProfit - totalPersonalExpenditure;

    const profitMargin = totalIncome > 0 ? ((grossProfit / totalIncome) * 100).toFixed(2) : 0;

    // Step 4: Build profit distribution per owner
    // Each owner gets: their personal expenditure reimbursement + % share of distributable profit
    const allProfitDistribution = farmOwners.map(fo => {
      const ownerKey = fo.ownerId._id.toString();
      const personalReimbursement = personalExpByOwner[ownerKey] || 0;
      const percentageShare = parseFloat(((distributableProfit * fo.ownershipPercentage) / 100).toFixed(2));
      const totalPayout = parseFloat((personalReimbursement + percentageShare).toFixed(2));

      return {
        owner: {
          id: fo.ownerId._id,
          name: fo.ownerId.name,
          username: fo.ownerId.username
        },
        ownershipPercentage: fo.ownershipPercentage,
        investment: fo.investment || 0,
        personalExpenditure: personalReimbursement,
        percentageShare,
        totalPayout
      };
    });

    // ── Privacy: filter based on role ──
    // Owners see ONLY their own row; superadmin sees all; managers see no ownership breakdown
    let profitDistribution = [];
    let ownersInfo = [];

    if (req.user.role === 'superadmin') {
      profitDistribution = allProfitDistribution;
      ownersInfo = farmOwners.map(fo => ({
        id: fo.ownerId._id,
        name: fo.ownerId.name,
        username: fo.ownerId.username,
        ownershipPercentage: fo.ownershipPercentage,
        investment: fo.investment || 0
      }));
    } else if (req.user.role === 'owner') {
      // Only show the current owner's own data
      profitDistribution = allProfitDistribution.filter(
        d => d.owner.id.toString() === req.user.userId.toString()
      );
      const myRecord = farmOwners.find(fo => fo.ownerId._id.toString() === req.user.userId.toString());
      if (myRecord) {
        ownersInfo = [{
          id: myRecord.ownerId._id,
          name: myRecord.ownerId.name,
          username: myRecord.ownerId.username,
          ownershipPercentage: myRecord.ownershipPercentage,
          investment: myRecord.investment || 0
        }];
      }
    }
    // managers: profitDistribution and ownersInfo remain empty (no ownership info shown)

    res.json({
      success: true,
      data: {
        farm: { id: farm._id, name: farm.farmName, location: farm.location },
        period: { startDate: startDate || 'All time', endDate: endDate || 'Present' },
        owners: ownersInfo,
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
          personalExpenditure: totalPersonalExpenditure,
          total: totalFarmExpenditure + totalPersonalExpenditure
        },
        income: { vendorPayments: totalIncome, total: totalIncome },
        leaves: {
          pluckedByLabour: totalLeavesPlucked,
          deliveredToVendors: totalLeavesDelivered,
          difference: totalLeavesPlucked - totalLeavesDelivered
        },
        profit: {
          grossProfit,
          totalPersonalExpenditure,
          distributableProfit,
          amount: grossProfit,
          margin: profitMargin + '%',
          status: grossProfit >= 0 ? 'Profit' : 'Loss'
        },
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

    // Owner info — filtered by role for privacy
    const farmOwners = await FarmOwner.find({ farmId: farm._id }).populate('ownerId', 'name username');
    let ownersInfo = [];
    if (req.user.role === 'superadmin') {
      ownersInfo = farmOwners.map(fo => ({
        name: fo.ownerId.name,
        ownershipPercentage: fo.ownershipPercentage,
        investment: fo.investment || 0
      }));
    } else if (req.user.role === 'owner') {
      const mine = farmOwners.find(fo => fo.ownerId._id.toString() === req.user.userId.toString());
      if (mine) {
        ownersInfo = [{ name: mine.ownerId.name, ownershipPercentage: mine.ownershipPercentage, investment: mine.investment || 0 }];
      }
    }

    res.json({
      success: true,
      data: {
        farm: { id: farm._id, name: farm.farmName, location: farm.location },
        owners: ownersInfo,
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

      // Personal expenditures per owner
      const personalExps = await PersonalExpenditure.find({ farmId: farm._id, ...dateQuery });
      const personalExpByOwner = {};
      for (const pe of personalExps) {
        const key = pe.ownerId.toString();
        personalExpByOwner[key] = (personalExpByOwner[key] || 0) + pe.amount;
      }
      const totalPersonalExpenditure = Object.values(personalExpByOwner).reduce((s, v) => s + v, 0);

      const income = vendorIncome[0]?.total || 0;
      const farmExpenditure = (dailyExp[0]?.total || 0) + (labourExp[0]?.total || 0) + (fixedAssetsAgg[0]?.total || 0) + totalOwnerInvestment;
      const grossProfit = income - farmExpenditure;
      const distributableProfit = grossProfit - totalPersonalExpenditure;

      const distribution = farmOwners.map(fo => {
        const ownerKey = fo.ownerId._id.toString();
        const personalReimbursement = personalExpByOwner[ownerKey] || 0;
        const percentageShare = parseFloat(((distributableProfit * fo.ownershipPercentage) / 100).toFixed(2));
        return {
          owner: { id: fo.ownerId._id, name: fo.ownerId.name, username: fo.ownerId.username },
          ownershipPercentage: fo.ownershipPercentage,
          investment: fo.investment || 0,
          personalExpenditure: personalReimbursement,
          percentageShare,
          totalPayout: parseFloat((personalReimbursement + percentageShare).toFixed(2))
        };
      });

      return {
        farmId: farm._id,
        farmName: farm.farmName,
        location: farm.location,
        owners: farmOwners.map(fo => ({
          name: fo.ownerId.name,
          ownershipPercentage: fo.ownershipPercentage
        })),
        income,
        expenditure: farmExpenditure + totalPersonalExpenditure,
        grossProfit,
        totalPersonalExpenditure,
        distributableProfit,
        profit: grossProfit,
        profitDistribution: distribution
      };
    }));

    res.json({ success: true, data: profitSummary });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
