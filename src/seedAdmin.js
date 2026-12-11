import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User.js';

dotenv.config({ path: './config/config.env' });

const seedAdmin = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const phoneNumber = process.env.SEED_ADMIN_PHONE || '09120000000';

    const existingUser = await User.findOne({ phoneNumber });

    if (existingUser) {
      console.log('این کاربر قبلاً وجود دارد.');
      return;
    }

    await User.create({
      name: 'مدیر سیستم',
      phoneNumber,
      naturalOrLegal: 'natural',
      nationalId: '0000000000',
      role: 'admin',
      password: process.env.SEED_ADMIN_PASSWORD || 'Test@123456',
    });

    console.log('کاربر مدیر با موفقیت ساخته شد.');
  } catch (error) {
    console.error('خطا در ساخت مدیر:', error);
  } finally {
    await mongoose.disconnect();
  }
};

seedAdmin();
