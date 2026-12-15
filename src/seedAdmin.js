import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User.js';
import { randomBytes } from 'node:crypto';
import { seedNationalId } from './utils/seedNationalId.js';

dotenv.config({ path: './config/config.env' });

const seedAdmin = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    const phoneNumber = process.env.SEED_ADMIN_PHONE || '09120000001';

    const existingUser = await User.findOne({ phoneNumber });

    if (existingUser) {
      console.log('این کاربر قبلاً وجود دارد.');
      return;
    }

    const password = process.env.SEED_ADMIN_PASSWORD || randomBytes(15).toString('base64url');
    const admin = await User.create({
      name: 'مدیر آزمایشی پیشوا',
      title: 'مدیر سیستم',
      phoneNumber,
      naturalOrLegal: 'natural',
      nationalId: seedNationalId(0),
      role: 'admin',
      isActive: true,
      isFirstLogin: true,
      password,
    });

    console.log('کاربر مدیر با موفقیت ساخته شد.');
    console.log('Phone:', admin.phoneNumber);
    if (!process.env.SEED_ADMIN_PASSWORD) console.log('Initial password:', password);
  } catch (error) {
    process.exitCode = 1;
    console.error('خطا در ساخت مدیر:', error);
  } finally {
    await mongoose.disconnect();
  }
};

seedAdmin();
