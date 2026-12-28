import mongoose from 'mongoose';

export const sourceTypes = ['Contract', 'WaterSubscription'];
const schema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, immutable: true, match: /^[a-z][a-z0-9-]*$/ },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  unit: { type: String, required: true, trim: true, maxlength: 40 },
  sourceType: { type: String, required: true, immutable: true, enum: sourceTypes },
  vatExempt: Boolean,
  hasLevies: Boolean,
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

export default mongoose.model('Service', schema);
