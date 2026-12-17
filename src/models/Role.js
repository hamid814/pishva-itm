import mongoose from 'mongoose';
import { permissions } from '../rbac.js';

const roleSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true },
  code: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    match: /^[a-z][a-z0-9_-]*$/,
    unique: true,
    immutable: true,
  },
  permissions: {
    type: [{ type: String, required: true, enum: Object.values(permissions) }],
    required: true,
    default: [],
    validate: {
      validator: (items) => new Set(items).size === items.length,
      message: 'مجوز تکراری مجاز نیست.',
    },
  },
  isActive: { type: Boolean, required: true, default: true },
}, { timestamps: true });

roleSchema.statics.catalog = async function () {
  const roles = await this.find().lean();
  for (const role of roles) {
    if (role.code === 'contractor' && role.name === 'پیمانکار') {
      role.name = 'طرف قرارداد';
    }
  }
  return roles;
};

export default mongoose.model('Role', roleSchema);
