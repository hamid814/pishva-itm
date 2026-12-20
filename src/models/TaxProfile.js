import mongoose from 'mongoose';

// One direct API v2 profile per company. Credentials stay outside MongoDB.
const schema = new mongoose.Schema({
  _id: { type: String, match: /^[0-9]{11}$/ },
  memoryId: { type: String, required: true, match: /^[A-Z0-9]{6}$/ },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export default mongoose.model('TaxProfile', schema);
