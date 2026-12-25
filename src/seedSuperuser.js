import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import User from './models/User.js';
import Role from './models/Role.js';
import { seedNationalId } from './utils/seedNationalId.js';
import { normalizeDigits } from './utils/normalize.js';

dotenv.config({ path: './config/config.env' });

try {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || '';
  const phoneNumber = normalizeDigits(process.env.SEED_SUPERUSER_PHONE ?? '09120000002').trim();
  if (process.env.NODE_ENV !== 'development' ||
      !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/[\w-]+-(dev|test)$/.test(uri)) {
    throw new Error('فقط در حالت development با دیتابیس محلی دارای پسوند -dev یا -test اجرا کنید.');
  }
  if (!/^09\d{9}$/.test(phoneNumber)) throw new Error('شماره SEED_SUPERUSER_PHONE معتبر نیست.');
  await mongoose.connect(uri, { directConnection:true, serverSelectionTimeoutMS:5000 });
  const role = await Role.findOne({ code:'superuser', isActive:true });
  if (!role) throw new Error('نقش سوپریوزر فعال پیدا نشد. ابتدا npm run seed:roles را اجرا کنید.');
  const existing = await User.findOne({ phoneNumber });
  if (existing) {
    if (!existing.isActive || !existing.roles?.some(id => String(id) === String(role._id))) {
      throw new Error('شماره در استفاده است. برای حساب جدید SEED_SUPERUSER_PHONE را تغییر دهید.');
    }
    console.log('سوپریوزر فعال قبلاً ساخته شده است. رمز عبور تغییر نکرد.');
  } else {
    const password = randomBytes(18).toString('base64url');
    await User.create({
      name:'سوپریوزر آزمایشی نیما', title:'آقای', phoneNumber,
      naturalOrLegal:'natural', nationalId:seedNationalId(800000),
      role:'superuser', roles:[role._id], isActive:true, isFirstLogin:true, password,
    });
    console.log('Phone:', phoneNumber);
    console.log('Initial password:', password);
  }
} catch (error) {
  process.exitCode = 1;
  console.error(error.constructor === Error ? error.message : 'ساخت سوپریوزر انجام نشد. اتصال دیتابیس و اطلاعات حساب را بررسی کنید.');
} finally {
  await mongoose.disconnect();
}
