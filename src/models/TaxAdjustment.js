import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  companyId: { type:String, required:true },
  invoice: { type:mongoose.Schema.Types.ObjectId, required:true },
  createdBy: { type:mongoose.Schema.Types.ObjectId, required:true },
  revision: { type:Number, required:true },
  kind: { type:String, enum:['original','correct','cancel','return'], required:true },
  taxid:String, irtaxid:String, ins:Number,
  reason: { type:String, required:true, maxlength:500 },
  subtotal:Number, tax:Number, total:Number,
  lines:[{ index:Number, quantity:Number, rate:Number, amount:Number, tax:Number, total:Number }],
}, { timestamps:true });
schema.index({companyId:1, invoice:1, revision:-1}, {unique:true});
// Local proposals and manual attestations share one optimistic revision counter.
schema.index({companyId:1,taxid:1}, {unique:true,partialFilterExpression:{taxid:{$type:'string'}}});
export default mongoose.model('TaxAdjustment',schema);
