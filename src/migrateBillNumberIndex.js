import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Bill from './models/Bill.js';

// Run with billing writes paused. Never drop an index unless the replacement
// is already enforcing uniqueness and the old index has exactly the known shape.
export async function migrateBillNumberIndex(collection, apply = false) {
  const indexes = await collection.indexes();
  const old = indexes.find(i => i.name === 'number_1');
  if (old && (!old.unique || old.sparse || old.partialFilterExpression || old.collation ||
      old.key.number !== 1 || Object.keys(old.key).length !== 1)) {
    throw new Error('ساختار ایندکس قبلی ناشناخته است.');
  }
  const invalid = await collection.findOne({ $or: [
    { status: 'draft', number: { $ne: null } },
    { status: { $ne: 'draft' }, number: { $not: /\S/ } },
  ] }, { projection: { _id: 1 } });
  if (invalid) throw new Error('شماره قبض یا پیش‌نویس قدیمی نیازمند بررسی است: ' + invalid._id);
  const [key, options] = Bill.schema.indexes().find(([key]) => key.number);
  if (!apply) return { oldIndex: !!old, replacement: options.name, applied: false };
  await collection.createIndex(key, options);
  const replacement = (await collection.indexes()).find(i => i.name === options.name);
  if (!replacement?.unique || replacement.key.number !== 1 ||
      replacement.partialFilterExpression?.number?.$type !== 'string' ||
      replacement.partialFilterExpression.number.$gt !== '') throw new Error('ایندکس جایگزین تأیید نشد.');
  if (old) await collection.dropIndex(old.name);
  return { oldIndex: !!old, replacement: options.name, applied: true };
}

if (import.meta.main) {
  dotenv.config({ path: './config/config.env' });
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI, {
      autoIndex: false, autoCreate: false,
    });
    console.log(await migrateBillNumberIndex(Bill.collection, process.argv.includes('--apply')));
  } finally { await mongoose.disconnect(); }
}
