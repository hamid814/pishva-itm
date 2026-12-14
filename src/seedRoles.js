import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Role from './models/Role.js';
import { defaultRoles } from './rbac.js';

dotenv.config({ path: './config/config.env' });

try {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('آدرس دیتابیس تنظیم نشده است.');
  await mongoose.connect(uri);
  await Role.init();

  for (const data of defaultRoles) {
    const role = new Role(data);
    await role.validate();
    const now = new Date();
    await Role.updateOne(
      { code: role.code },
      { $setOnInsert: { ...role.toObject(), createdAt: now, updatedAt: now } },
      { upsert: true, timestamps: false },
    );
  }
  console.log('نقش‌های پایه بررسی شدند. نقش‌های موجود بدون تغییر ماندند.');
} finally {
  await mongoose.disconnect();
}
