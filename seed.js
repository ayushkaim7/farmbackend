// seed.js - Create or reset super admin
//
// Usage:
//   npm run seed                                    → Create superadmin (skips if exists)
//   npm run seed:reset                              → Delete old superadmin + create new one
//   npm run seed:reset -- --user=x --pass=y         → Reset with custom credentials

const mongoose = require('mongoose');
const dotenv = require('dotenv');
dotenv.config();

const User = require('./models/User');

const isReset = process.argv.includes('--reset');

// Parse optional flags
const userArg = process.argv.find(a => a.startsWith('--user='));
const passArg = process.argv.find(a => a.startsWith('--pass='));
const nameArg = process.argv.find(a => a.startsWith('--name='));

const username = userArg ? userArg.split('=')[1] : 'admin';
const password = passArg ? passArg.split('=')[1] : 'admin123';
const name = nameArg ? nameArg.split('=')[1] : 'Super Admin';

async function seed() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/farm-management');
    console.log('Connected to MongoDB');

    if (isReset) {
      const deleted = await User.deleteMany({ role: 'superadmin' });
      console.log(`Deleted ${deleted.deletedCount} existing superadmin(s)`);
    } else {
      const existing = await User.findOne({ role: 'superadmin' });
      if (existing) {
        console.log('Super admin already exists:', existing.username);
        console.log('Use --reset flag to replace it: npm run seed:reset');
        process.exit(0);
      }
    }

    const admin = new User({ username, password, name, role: 'superadmin' });
    await admin.save();

    console.log('\nSuper admin created successfully!');
    console.log(`  Username: ${username}`);
    console.log(`  Password: ${password}`);
    console.log(`  Name:     ${name}`);
    process.exit(0);
  } catch (err) {
    console.error('Seed error:', err.message);
    process.exit(1);
  }
}

seed();
