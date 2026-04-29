// server.js
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/farm-management', {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log('MongoDB connected successfully'))
.catch(err => console.error('MongoDB connection error:', err));

// Import Routes
const authRoutes = require('./routes/auth.routes');
const superAdminRoutes = require('./routes/superadmin.routes');
const ownerRoutes = require('./routes/owner.routes');
const managerRoutes = require('./routes/manager.routes.js');
const labourRoutes = require('./routes/labour.routes');
const vendorRoutes = require('./routes/vendor.routes');
const expenditureRoutes = require('./routes/expenditure.routes');
const analyticsRoutes = require('./routes/analytics.routes');

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/superadmin', superAdminRoutes);
app.use('/api/owner', ownerRoutes);
app.use('/api/manager', managerRoutes);
app.use('/api/labour', labourRoutes);
app.use('/api/vendor', vendorRoutes);
app.use('/api/expenditure', expenditureRoutes);
app.use('/api/analytics', analyticsRoutes);


app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'Server working fine', timestamp: new Date().toISOString() });
});

// Internal self-ping every 3 minutes (attempts to keep the app active)
const getHealthUrl = () => {
  const externalUrl = process.env.SELF_PING_URL || process.env.RENDER_EXTERNAL_URL;
  if (externalUrl) {
    return externalUrl.startsWith('http') ? `${externalUrl}/api/health` : `https://${externalUrl}/api/health`;
  }
  return `https://captdeep-farm-backend.onrender.com/api/health`;
};

setInterval(async () => {
  const url = getHealthUrl();
  try {
    const response = await fetch(url);
    console.log(`[self-ping] ${new Date().toISOString()} - ${url} - ${response.status}`);
  } catch (error) {
    console.error('[self-ping] error', error);
  }
}, 3 * 60 * 1000);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});