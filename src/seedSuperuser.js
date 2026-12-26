import { randomBytes } from 'node:crypto';
import { normalizeDigits } from './utils/normalize.js';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Role from './models/Role.js';
import User from './models/User.js';
import { seedNationalId } from './utils/seedNationalId.js';

dotenv.config({ path: './config/config.env' });

async function seedSuperuser() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || '';
  // Only generate temporary credentials for a local development database.
  const local = process.env.NODE_ENV === 'development' &&
    /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/[\w-]+-(dev|test)(\?replicaSet=[\w.-]+)?$/.test(uri);
  const generate = local && process.env.SEED_SUPERUSER_PASSWORD === undefined;
  const phoneNumber = normalizeDigits(process.env.SEED_SUPERUSER_PHONE ?? (generate ? '09120000002' : '')).trim();
  const password = generate ? randomBytes(18).toString('base64url') : process.env.SEED_SUPERUSER_PASSWORD;
  if (!/^09[0-9]{9}$/.test(phoneNumber)) throw new Error('Invalid SEED_SUPERUSER_PHONE');
  if (!password || password.trim().length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Set SEED_SUPERUSER_PASSWORD (minimum 12 characters, maximum 72 bytes)');
  }

  await mongoose.connect(uri, local ? { directConnection: true, serverSelectionTimeoutMS: 5000 } : {});
  const role = await Role.findOne({ code: 'superuser', isActive: true });
  if (!role) throw new Error('Run npm run seed:roles:water first');

  const nationalId = seedNationalId(generate ? 800000 : 90000);
  if (await User.exists({ $or: [{ phoneNumber }, { nationalId }] })) {
    console.log('Phone or test ID already registered. No changes made.');
    return;
  }

  await User.create({
    name: generate ? 'سوپریوزر آزمایشی نیما' : 'مدیر ارشد آزمایشی پیشوا',
    title: generate ? 'آقای' : 'مدیر ارشد',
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
  if (generate) console.log('Phone:', phoneNumber, 'Initial password:', password);
}

try {
  await seedSuperuser();
} catch (error) {
  console.error('Superuser seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
