import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  subscription: { type: mongoose.Schema.Types.Mixed, required: true },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deletedAt: { type: Date, default: Date.now },
});

export default mongoose.model('DeletedWaterSubscription', schema);
