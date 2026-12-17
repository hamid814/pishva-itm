import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import BankAccount from '../src/models/BankAccount.js';
import { saveAccount } from '../src/controllers/bankAccountController.js';

const actor = new mongoose.Types.ObjectId();
const body = { bank: 'بانک نمونه', title: 'دریافت', accountNumber: '۰۰۱-۲٣', isActive: true };
const create = props => new BankAccount({ ...body, createdBy: actor, updatedBy: actor, ...props });

test('bank account preserves leading zeroes, checks IBAN checksum and permits omitted IBAN', async () => {
  const account = create();
  assert.equal(account.accountNumber, '00123');
  const digits = '1234567890123456789012';
  const check = String(98n - BigInt(digits + '182700') % 97n).padStart(2, '0');
  account.iban = 'ir' + check + ' ' + digits;
  await account.validate();
  assert.equal(account.iban, 'IR' + check + digits);
  account.iban = check + digits.slice(0, -1) + '3';
  await assert.rejects(account.validate(), /iban/);
  account.iban = '';
  await account.validate();
  assert.equal(account.iban, undefined);
  await assert.rejects(create({ accountNumber: 'abc' }).validate(), /accountNumber/);
});

test('account updates reject stale versions, record editor and support deactivation', async t => {
  const account = create({ __v: 2 });
  t.mock.method(BankAccount, 'findById', async () => account);
  const save = t.mock.method(account, 'save', async () => account.validate());
  const req = { user: { _id: new mongoose.Types.ObjectId() }, params: { id: account.id },
    body: { ...body, isActive: false, __v: 1 } };
  const res = { status(code) { this.code = code; return this; }, json() {} };
  await saveAccount(req, res);
  assert.equal(res.code, 409);
  assert.equal(save.mock.calls.length, 0);
  req.body.__v = 2;
  await saveAccount(req, res);
  assert.equal(res.code, 200);
  assert.equal(account.isActive, false);
  assert.ok(account.updatedBy.equals(req.user._id));
});
