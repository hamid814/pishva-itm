import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Role from './models/Role.js';
import User from './models/User.js';
import { seedNationalId } from './utils/seedNationalId.js';

dotenv.config({ path: './config/config.env' });

async function seedSuperuser() {
  const phoneNumber = process.env.SEED_SUPERUSER_PHONE?.trim();
  const password = process.env.SEED_SUPERUSER_PASSWORD;
  if (!/^09[0-9]{9}$/.test(phoneNumber)) throw new Error('Invalid SEED_SUPERUSER_PHONE');
  if (!password || password.trim().length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Set SEED_SUPERUSER_PASSWORD (minimum 12 characters, maximum 72 bytes)');
  }

  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  const role = await Role.findOne({ code: 'superuser' });
  if (!role) throw new Error('Run npm run seed:roles:water first');

  const nationalId = seedNationalId(90000);
  if (await User.exists({ $or: [{ phoneNumber }, { nationalId }] })) {
    console.log('Phone or test ID already registered. No changes made.');
    return;
  }

  await User.create({
    name: 'مدیر ارشد آزمایشی پیشوا',
    title: 'مدیر ارشد',
    phoneNumber,
    naturalOrLegal: 'natural',
    nationalId,
    role: role.code,
    roles: [role._id],
    isActive: true,
    isFirstLogin: true,
    password,
  });
  console.log('Superuser created.');
}

try {
  await seedSuperuser();
} catch (error) {
  console.error('Superuser seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
