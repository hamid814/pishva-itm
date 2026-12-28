import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Service from './models/Service.js';

const defaults = [
  ['water', 'مصرف آب', 'مترمکعب', 'WaterSubscription', true],
  ['water-fee', 'آبونمان آب', 'ماه', 'WaterSubscription', true],
  ['charge-fixed', 'شارژ ثابت', 'قرارداد', 'Contract', true],
  ['charge-variable', 'شارژ متغیر', 'مترمربع', 'Contract', true],
  ['sewage', 'تخلیه فاضلاب', 'مترمکعب', 'Contract', false],
  ['waste', 'جمع‌آوری زباله', 'نوبت', 'Contract', false],
  ['asphalt', 'آسفالت', 'مترمربع', 'Contract', false],
];

export async function seedServices() {
  await Service.init();
  for (const [code, title, unit, sourceType, isActive] of defaults) {
    const now = new Date();
    const tax = code.startsWith('charge-') ? { vatExempt: true, hasLevies: false } : {};
    await Service.updateOne({ code },
      { $setOnInsert: { code, title, unit, sourceType, isActive, ...tax, createdAt: now, updatedAt: now } },
      { upsert: true, runValidators: true, timestamps: false });
  }
  const ready = await Service.countDocuments({
    code: { $in: ['charge-fixed', 'charge-variable'] }, sourceType: 'Contract',
    isActive: true, vatExempt: true, hasLevies: false,
  });
  if (ready !== 2) throw new Error('تنظیمات خدمات شارژ موجود نیاز به بررسی دارد.');
  await Service.updateOne({ code: 'charge', isActive: true }, { $set: { isActive: false } });
}

if (import.meta.main) {
  dotenv.config({ path: './config/config.env' });
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    await seedServices();
    console.log('Service catalog ready');
  } finally { await mongoose.disconnect(); }
}
