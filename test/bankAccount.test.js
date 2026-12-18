import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import BankAccount from '../src/models/BankAccount.js';
import { listCompanyAccounts, saveAccount } from '../src/controllers/bankAccountController.js';
import { authorize } from '../src/middlewares/authMiddleware.js';
import { permissions } from '../src/rbac.js';
import Role from '../src/models/Role.js';

test('legacy company account access respects explicit revocation', async t => {
  t.mock.method(Role, 'find', () => ({ lean: () => [
    { code: 'contractor', permissions: [] }, { code: 'superuser', permissions: [] },
    { code: 'contractor', permissions: [], companyAccountsConfigured: true },
    { code: 'employee', permissions: [] },
  ] }));
  const roles = await Role.catalog();
  assert.deepEqual(roles.map(r => r.permissions.includes(permissions.readCompanyAccounts)), [true, true, false, false]);
});

test('company accounts require an active grant and expose only active payment destinations', async t => {
  const check = authorize(permissions.readCompanyAccounts);
  const res = { status(code) { this.code = code; return this; }, set() { return this; }, json() {} };
  for (const role of [{ permissions: [permissions.readCompanyAccounts], isActive: false },
    { code: 'contractor', permissions: [], isActive: true }]) {
    check({ actorRoles: [role] }, res, () => assert.fail('unexpected access'));
    assert.equal(res.code, 403);
  }
  const find = t.mock.method(BankAccount, 'find', filter => {
    assert.deepEqual(filter, { isActive: true });
    return {
      select(fields) { assert.equal(fields, 'title bank accountNumber cardNumber iban'); return this; },
      sort() { return this; }, lean: () => [],
    };
  });
  const req = { actorRoles: [{ code: 'employee', permissions: [permissions.readCompanyAccounts], isActive: true }] };
  await check(req, res, () => listCompanyAccounts(req, res));
  assert.equal(find.mock.calls.length, 1);
});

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

test('optional card number accepts formatted digits, rejects invalid input and can be cleared', async () => {
  const account = create({ cardNumber: '۰۰۱۲-٣٤٥٦ 7890 1234' });
  await account.validate();
  assert.equal(account.cardNumber, '0012345678901234');
  for (const value of ['123', '001234567890123x', '00123456789012345']) {
    account.cardNumber = value;
    await assert.rejects(account.validate(), /cardNumber/);
  }
  account.cardNumber = '';
  await account.validate();
  assert.equal(account.cardNumber, undefined);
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
