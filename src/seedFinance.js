import { createHash, randomBytes } from 'node:crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import sharp from 'sharp';
import moment from 'moment-jalaali';
import { defaultRoles } from './rbac.js';
import Role from './models/Role.js';
import User from './models/User.js';
import Contract from './models/Contract.js';
import Bill from './models/Bill.js';
import Payment from './models/Payment.js';
import BankAccount from './models/BankAccount.js';
import Service from './models/Service.js';
import { createAccount } from './utils/contracts.js';
import { seedNationalId } from './utils/seedNationalId.js';
import { parseDate, tehranToday } from './utils/subscriptionFields.js';
import { formatJalaliDate } from './utils/date.js';
import { planAllocation } from './utils/paymentAllocation.js';
import { finish } from './controllers/allocationController.js';
import { seedServices } from './seedServices.js';

const hash = key => createHash('sha256').update('finance-demo-v1/' + key).digest('hex');
const id = key => new mongoose.Types.ObjectId(hash(key).slice(0, 24));
const contractor = id('contractor'), staff = id('accountant');
const date = days => formatJalaliDate(moment(parseDate(tehranToday())).add(days, 'days').toDate());

async function user(code, index, name) {
  if (!await Role.exists({ code })) await Role.create(defaultRoles.find(r => r.code === code));
  if (await User.exists({ _id: id(code) })) return;
  const password = process.env.SEED_USER_PASSWORD || randomBytes(18).toString('base64url');
  const phoneNumber = '0997720000' + index;
  await createAccount({ _id: id(code), name, role: code, phoneNumber, password, isFirstLogin: false,
    isActive: true, nationalId: seedNationalId(74000 + index), naturalOrLegal: 'natural' },
  { contractNumber: 980001, plateNumber: '801', area: 500, businessType: 'نمونه مالی', contractStartDate: '1400-01-01' });
  if (!process.env.SEED_USER_PASSWORD && process.stdout.isTTY) console.log(phoneNumber, password);
}

async function setup() {
  await seedServices();
  await user('contractor', 1, 'طرف قرارداد نمونه مالی');
  await user('accountant', 2, 'حسابدار نمونه مالی');
  const contract = await Contract.findOne({ contractNumber: 980001, user: contractor });
  const service = await Service.findOneAndUpdate({ code: 'finance-demo' }, {
    $setOnInsert: { title: 'خدمت نمونه مالی', unit: 'مترمربع', sourceType: 'Contract', isActive: true },
  }, { upsert: true, returnDocument: 'after', timestamps: false });
  if (!contract || !service.isActive) throw new Error('Demo contract or active demo service missing');
  const account = await BankAccount.findById(id('bank')) ?? await BankAccount.create({
    _id: id('bank'), title: 'دریافت نمونه مالی', bank: 'بانک آزمایشی', accountNumber: '0000980001',
    createdBy: staff, updatedBy: staff,
  });
  const { title, bank, accountNumber } = account;
  return { contract, service, account: account._id, destination: { title, bank, accountNumber } };
}

async function invoice(key, context) {
  const _id = id('bill-' + key);
  return await Bill.findById(_id) ?? Bill.create({ _id, number: 'DEMO-' + key.toUpperCase(),
    contractor, issuedBy: staff, status: 'issued', issuedOn: date(-15), dueOn: date(10),
    lines: [{ service: context.service._id, sourceId: context.contract._id, quantity: 500,
      rate: 100000, amount: 50000000, description: 'خدمت آزمایشی برای بررسی پرداخت' }] });
}

async function photo(tracking, amount) {
  return sharp(Buffer.from(`<svg width="900" height="510" xmlns="http://www.w3.org/2000/svg">
    <rect width="900" height="510" fill="#edf6f5"/><rect width="900" height="100" fill="#174847"/>
    <g font-family="Arial" font-size="32" fill="#133238">
    <text x="50" y="65" fill="white">DEMO ONLY  /  NOT A BANK DOCUMENT</text>
    <text x="50" y="180">Payment reference: ${tracking}</text>
    <text x="50" y="255">Amount: ${amount.toLocaleString('en-US')} IRR</text>
    <text x="50" y="330">Contract: 980001</text>
    <text x="50" y="405">Date: ${date(-2)}</text></g></svg>`)).jpeg().toBuffer();
}

async function receipts(ctx) {
  const bill = await invoice('receipts', ctx);
  const review = { by: staff, at: new Date() };
  for (const [i, status] of ['review', 'review', 'pending', 'approved', 'rejected'].entries()) {
    const key = 'receipt-' + i, tracking = 'DEMO-R' + (i + 1), amount = (i + 1) * 1000000;
    if (await Payment.exists({ _id: id(key) })) continue;
    await Payment.create({ _id: id(key), requestId: hash(key).slice(0, 36), contractor, bill: bill._id,
      account: ctx.account, destination: ctx.destination, createdBy: contractor, submittedByContractor: true,
      amount, tracking, receivedOn: date(-2), method: ['transfer', 'pos', 'gateway'][i % 3],
      receiptPhoto: await photo(tracking, amount), status, requiresManager: i === 1 || status === 'pending',
      review: status === 'review' ? undefined : status === 'rejected' ? { ...review, reason: 'مغایرت مبلغ واریزی با گردش حساب نمونه' } : review,
      approval: status === 'approved' ? review : undefined });
  }
}

async function cheques(ctx) {
  const bill = await invoice('cheques', ctx);
  const at = new Date();
  for (const [key, entries] of [
    ['open', [[-3, 'received'], [0, 'received'], [2, 'received'], [30, 'received']]],
    ['history', [[-8, 'cleared'], [-6, 'returned']]],
  ]) {
    const _id = id(key);
    let payment = await Payment.findById(_id).lean();
    if (!payment) {
      const cheques = entries.map(([days, status], i) => ({
        number: 'DEMO-' + (key === 'open' ? 1001 : 2001) + '-' + (i + 1),
        dueOn: date(days), status, amount: 3000000 + i * 1000000,
        ...(status !== 'received' && { resolvedBy: staff, resolvedAt: at }),
        ...(status === 'cleared' && { clearance: { account: ctx.account, ...ctx.destination, date: date(days) } }),
        ...(status === 'returned' && { reason: 'کسری موجودی نمونه' }),
      }));
      const data = { _id, requestId: hash(key).slice(0, 36), contractor, bill: bill._id, createdBy: staff,
        account: ctx.account, destination: ctx.destination, method: 'cheque', cheques,
        amount: cheques.reduce((sum, c) => sum + c.amount, 0), tracking: 'DEMO-' + key,
        receivedOn: date(-10), status: 'approved', requiresManager: false, approval: { by: staff, at } };
      if (key === 'open' && bill.status === 'issued' && !bill.paid) {
        const { rows } = planAllocation(data, [bill], 'fifo');
        data.operation = { _id: id('initial-allocation'), mode: 'fifo', reverse: false, by: staff, at, rows };
      }
      payment = (await Payment.create(data)).toObject();
    }
    if (payment.operation?._id.equals(id('initial-allocation'))) {
      await finish(payment, { status() { throw new Error('Seed allocation conflict'); },
        json(result) { if (result.partial) throw new Error('Check demo allocation'); } });
    }
  }
}

export async function seedFinance(stage = 'all') {
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(mongoose.connection.host)) {
    throw new Error('Finance demo requires a local development database');
  }
  if (!['all', 'receipts', 'cheques'].includes(stage)) throw new Error('Unknown finance seed');
  const ctx = await setup();
  if (stage !== 'cheques') await receipts(ctx);
  if (stage !== 'receipts') await cheques(ctx);
}

if (import.meta.main) {
  dotenv.config({ path: './config/config.env' });
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    await seedFinance(process.argv[2]);
    console.log('Finance demo ready:', process.argv[2] || 'all');
  } finally { await mongoose.disconnect(); }
}
