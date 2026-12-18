import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Bill from '../src/models/Bill.js';
import Payment from '../src/models/Payment.js';
import { myBillDetails, ownBill, photo, reviewerOnly, reviewReceipt } from '../src/controllers/receiptController.js';

const id = () => new mongoose.Types.ObjectId();
const request = () => ({ user: { _id: id() }, actorRoles: [{ code: 'contractor', isActive: true }],
  params: { id: String(id()) }, body: { action: 'accept' } });
const response = () => ({ status(code) { this.code = code; return this; }, sendStatus(code) { this.code = code; },
  json(body) { this.body = body; } });

test('contractor bill details exclude drafts and other owners', async t => {
  const req = request(), res = response();
  t.mock.method(Bill, 'findOne', filter => {
    assert.equal(filter.contractor, req.user._id);
    assert.equal(filter._id, req.params.id);
    assert.deepEqual(filter.status.$in, ['issued', 'partial', 'paid', 'cancelled']);
    return { select() { return this; }, populate() { return this; }, lean: async () => null };
  });
  await myBillDetails(req, res);
  assert.equal(res.code, 404);
});

test('contractor receipt and photo queries exclude other owners', async t => {
  const req = request(), res = response();
  t.mock.method(Bill, 'findOne', filter => {
    assert.equal(filter.contractor, req.user._id);
    return { select: () => ({ lean: async () => null }) };
  });
  t.mock.method(Payment, 'findOne', filter => {
    assert.equal(filter.contractor, req.user._id);
    return { select: async () => null };
  });
  await ownBill(req, res, () => assert.fail());
  assert.equal(res.code, 404);
  await photo(req, res);
  assert.equal(res.code, 404);
  reviewerOnly(req, res, () => assert.fail());
  assert.equal(res.code, 403);
});

test('receipt review enforces snapshot, reason, independent reviewer and single transition', async t => {
  const req = request(), res = response();
  let requiresManager = true;
  t.mock.method(Payment, 'findOne', () => ({ select: () => ({ lean: async () => ({ requiresManager }) }) }));
  const update = t.mock.method(Payment, 'updateOne', async filter => {
    assert.equal(filter.status, 'review');
    assert.equal(filter.contractor.$ne, req.user._id);
    return { matchedCount: 1 };
  });
  await reviewReceipt(req, res);
  assert.equal(res.body.status, 'pending');
  requiresManager = false;
  await reviewReceipt(req, res);
  assert.equal(res.body.status, 'approved');
  req.body.action = 'reject';
  await reviewReceipt(req, res);
  assert.equal(res.code, 400);
  req.body.reason = 'شماره اشتباه';
  await reviewReceipt(req, res);
  assert.equal(res.body.status, 'rejected');
  assert.equal(update.mock.calls[2].arguments[1].$set.review.reason, req.body.reason);
  update.mock.mockImplementation(async () => ({ matchedCount: 0 }));
  await reviewReceipt(req, res);
  assert.equal(res.code, 409);
});
