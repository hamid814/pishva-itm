import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id:{ type:String, required:true },
  revision:{ type:Number, required:true, min:1 },
  sealed:{ type:String, required:true, select:false },
  fingerprint:{ type:String, required:true },
  version:{ type:String, enum:['v1','v2'], required:true },
  updatedBy:{ type:mongoose.Schema.Types.ObjectId, ref:'User', required:true },
}, { timestamps:true });

export default mongoose.model('TaxCredential',schema);
