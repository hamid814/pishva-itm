import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Service from './models/Service.js';

const defaults = [
  ['water', 'مصرف آب', 'مترمکعب', 'WaterSubscription', true],
  ['water-fee', 'آبونمان آب', 'ماه', 'WaterSubscription', true],
  ['charge', 'شارژ شهرک', 'مترمربع', 'Contract', true],
  ['sewage', 'تخلیه فاضلاب', 'مترمکعب', 'Contract', false],
  ['waste', 'جمع‌آوری زباله', 'نوبت', 'Contract', false],
  ['asphalt', 'آسفالت', 'مترمربع', 'Contract', false],
];

export async function seedServices() {
  await Service.init();
  for (const [code, title, unit, sourceType, isActive] of defaults) {
    const now = new Date();
    await Service.updateOne({ code },
      { $setOnInsert: { code, title, unit, sourceType, isActive, createdAt: now, updatedAt: now } },
      { upsert: true, runValidators: true, timestamps: false });
  }
}

if (import.meta.main) {
  dotenv.config({ path: './config/config.env' });
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    await seedServices();
    console.log('Service catalog ready');
  } finally { await mongoose.disconnect(); }
}
