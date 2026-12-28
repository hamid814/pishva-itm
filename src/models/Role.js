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
  companyAccountsConfigured: { type: Boolean, default: true },
  isActive: { type: Boolean, required: true, default: true },
}, { timestamps: true });

roleSchema.statics.catalog = async function () {
  const roles = await this.find().lean();
  for (const role of roles) {
    // Existing protected superusers cannot edit their own role to add new grants.
    if (role.code === 'superuser') {
      for (const grant of Object.values(permissions).filter(p => p.startsWith('tax.') || p.startsWith('charge.') || p === permissions.transferContracts)) {
        if (!role.permissions.includes(grant)) role.permissions.push(grant);
      }
    }
    // Legacy roles lack the marker. An explicit revocation must survive subsequent logins.
    if (!role.companyAccountsConfigured && ['contractor', 'superuser'].includes(role.code) &&
        !role.permissions.includes(permissions.readCompanyAccounts)) {
      role.permissions.push(permissions.readCompanyAccounts);
    }
    if (role.code === 'contractor' && role.name === 'پیمانکار') {
      role.name = 'طرف قرارداد';
    }
  }
  return roles;
};

export default mongoose.model('Role', roleSchema);
