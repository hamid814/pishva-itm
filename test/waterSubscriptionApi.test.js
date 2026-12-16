import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import sharp from 'sharp';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import routes from '../src/routes/index.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import Street from '../src/models/Street.js';
import Contract from '../src/models/Contract.js';
import WaterSubscription from '../src/models/WaterSubscription.js';
import WaterReading from '../src/models/WaterReading.js';
import WaterTariff from '../src/models/WaterTariff.js';
import { seedServices } from '../src/seedServices.js';
import { tehranToday } from '../src/utils/subscriptionFields.js';
import { defaultRoles } from '../src/rbac.js';
import { listSubscriptions, saveSubscription } from '../src/controllers/waterSubscriptionController.js';

test('rejects invalid filters and protected subscription fields before querying', async () => {
  const res = { status: code => ({ json: () => code }) };
  for (const query of [{ page: '0.5' }, { street: 'bad' }, { meterType: 'gas' }, { search: ['a'] },
    { meterStatus: 'bad' }, { connectionStatus: 'bad' }]) {
    assert.equal(await listSubscriptions({ query }, res), 400);
  }
  for (const body of [{ latestReading: 1 }, { events: [] }, { connectionHistory: [] },
    { $set: {} }, { contracts: 'xyz' }, { meterInstallationDate: '1402-12-30' }, { hasShutoffValve: 'yes' }]) {
    assert.equal(await saveSubscription({ params: {}, body }, res), 400);
  }
});

// Run in a separate process with WATER_API_TEST=1 and a local MongoDB server.
test('subscription HTTP routes with a disposable local database', {
  skip: process.env.WATER_API_TEST !== '1',
}, async t => {
  const db = 'water_api_test_' + randomUUID().replaceAll('-', '');
  const port = Number(process.env.WATER_TEST_PORT || 27017);
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + db, { serverSelectionTimeoutMS: 3000 });
  t.after(async () => {
    try {
      if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await WaterSubscription.init();
  await WaterReading.init();
  await WaterTariff.init();
  const roles = await Role.insertMany(defaultRoles);
  const users = {};
  for (const role of roles) {
    const result = await User.collection.insertOne({
      name: role.code === 'contractor' ? 'صنعت پیشوا' : role.name,
      role: role.code, roles: [role._id], isActive: true, isFirstLogin: false,
      phoneNumber: String(role._id), nationalId: String(role._id),
    });
    users[role.code] = result.insertedId;
  }
  const street = await Street.create({ name: 'اول', readingOrder: 1 });
  const contracts = await Contract.insertMany([101, 102, 103].map(contractNumber => ({
    contractNumber, area: 10, user: users.contractor, plateNumber: 'پلاک ' + contractNumber,
  })));
  const app = express();
  app.use(express.json(), cookieParser());
  app.use('/api', routes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  process.env.JWT_SECRET = randomUUID();
  async function request(role, method, path, status, body) {
    const token = jwt.sign({ id: users[role] }, process.env.JWT_SECRET);
    const endpoint = path.startsWith('/contracts?') || path.startsWith('/users') || path.startsWith('/water/')
      ? path : '/water/subscriptions' + path;
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api' + endpoint, {
      method, headers: { Cookie: 'token=' + token, ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    if (response.headers.get('content-type') === 'image/jpeg') {
      assert.equal(response.status, status);
      assert.match(response.headers.get('cache-control'), /no-store/);
      return Buffer.from(await response.arrayBuffer());
    }
    const result = await response.text();
    if (Array.isArray(status)) {
      assert.ok(status.includes(response.status), result);
      return response.status;
    }
    assert.equal(response.status, status, result);
    return JSON.parse(result);
  }
  const rates = '/water/tariffs';
  const tariff = { title: 'تعرفه نمونه', effectiveFrom: '۱۴۰۳-۰۱-۰۱', waterRate: '۲۸۵۰۰۰',
    monthlyFixedFee: 2500000, vatRate: 10, sewageRate: 0 };
  await request('meterreader', 'GET', rates, 403);
  await request('admin', 'POST', rates, 403, tariff);
  await request('superuser', 'POST', rates, 400, { ...tariff, waterRate: -1 });
  await request('superuser', 'POST', rates, 201, tariff);
  await request('superuser', 'POST', rates, 409, tariff);
  const listed = (await request('boardmember', 'GET', rates, 200)).tariffs[0];
  assert.equal(listed.sewageRate, 0);
  assert.equal(listed.excessWaterRate, null);
  assert.equal(listed.createdBy._id, String(users.superuser));
  const preview = await request('accountant', 'POST', rates + '/preview', 200,
    { from: '1403-12-01', to: '1404-01-01', volume: '۱۰۰' });
  assert.equal(preview.total, 34100000);
  const fields = {
    street: street.id, readingOrder: 2, branchSize: '۰٫۵', contracts: contracts.slice(0, 2).map(c => c.id),
    meterType: 'smart', meterSerialNumber: 'SN.123', meterInstallationDate: '۱۴۰۳-۱۲-۳۰', hasShutoffValve: false,
  };
  await request('employee', 'GET', '', 403);
  await request('meterreader', 'POST', '', 403, fields);
  const { id } = await request('admin', 'POST', '', 201, fields);
  const available = await request('admin', 'GET', '/contracts?withoutWater=true&owner=' + users.contractor, 200);
  assert.deepEqual(available.contracts.map(c => c.contractNumber), [103]);
  await request('admin', 'POST', '', 409, fields);
  await request('admin', 'POST', '', 201, { ...fields, contracts: [contracts[2].id], readingOrder: 1 });
  await request('meterreader', 'PUT', '/' + id, 403, { branchSize: 1 });
  await request('admin', 'PUT', '/' + id, 400, { contracts: [contracts[0].id] });
  await request('admin', 'PUT', '/' + id, 200, { branchSize: 1 });
  await request('admin', 'GET', '/bad', 400);
  await request('admin', 'GET', '/' + new mongoose.Types.ObjectId(), 404);
  const eventsPath = '/' + id + '/events';
  const historyPath = '/' + id + '/connection-history';
  const event = { date: '۱۴۰۳-۱۲-۳۰', description: ' بازدید ' };
  await request('accountant', 'POST', eventsPath, 403, { events: [event] });
  await request('meterreader', 'POST', eventsPath, 400, { events: [event, { ...event, description: ' ' }] });
  await request('admin', 'POST', eventsPath, 400, { events: [{ ...event, date: '1402-12-30' }] });
  await request('admin', 'POST', '/' + new mongoose.Types.ObjectId() + '/events', 404, { events: [event] });
  const added = await request('meterreader', 'POST', eventsPath, 201, {
    events: [event, { date: '1404-01-02', description: 'تعویض کنتور' }],
  });
  assert.equal(added.added, 2);
  const change = { status: 'connected', date: '1404-01-02' };
  await request('meterreader', 'POST', historyPath, 403, change);
  await request('admin', 'POST', historyPath, 400, { ...change, status: 'normal' });
  await request('admin', 'POST', historyPath, 400, { ...change, date: '1500-01-01' });
  await request('admin', 'POST', historyPath, 201, change);
  await request('admin', 'POST', historyPath, 201, {
    ...change, status: 'disconnected', createdBy: users.employee, createdAt: '2020-01-01', description: 'تعمیرات',
  });
  await request('superuser', 'POST', historyPath, 201, { ...change, date: '1404-01-01' });
  const { subscription } = await request('meterreader', 'GET', '/' + id, 200);
  assert.equal(subscription.connectionStatus, 'disconnected');
  assert.equal(subscription.events.length, 2);
  assert.equal(subscription.events[0].date, '1403-12-30');
  assert.equal(subscription.events[0].description, 'بازدید');
  assert.equal(subscription.connectionHistory.length, 3);
  const disconnect = subscription.connectionHistory[1];
  assert.equal(disconnect.createdBy, String(users.admin));
  assert.equal(disconnect.createdByName, 'مدیر سیستم');
  assert.equal(disconnect.date, '1404-01-02');
  assert.equal(disconnect.description, 'تعمیرات');
  assert.ok(new Date(disconnect.createdAt) > new Date('2020-01-01'));
  assert.equal(subscription.meterInstallationDate, '1403-12-30');
  assert.equal(subscription.branchSize, 1);
  assert.equal(subscription.contracts.length, 2);
  assert.deepEqual(Object.keys(subscription.owner).sort(), ['_id', 'name']);
  assert.equal(subscription.contracts[0].calculatedWaterBillDebt, undefined);
  for (const [filter, expected] of [['search=۱۰۲', 1], ['search=پلاک ۱۰۱', 1], ['search=پیشوا', 2],
    ['search=SN.۱۲۳', 2], ['search=.*', 0], ['connectionStatus=disconnected', 1],
    ['street=' + street.id + '&meterType=smart', 2], ['contract=' + contracts[0].id, 1]]) {
    const result = await request('meterreader', 'GET', '?' + filter, 200);
    assert.equal(result.pagination.total, expected, filter);
    if (expected === 2) assert.equal(result.subscriptions[0].readingOrder, 1);
    if (expected) assert.equal(result.subscriptions[0].connectionHistory, undefined);
  }
  const { contracts: ignored, ...meter } = fields;
  const water = { mode: 'new', fields: meter };
  const customer = {
    name: 'Test', title: 'Test', phoneNumber: '09121234567', password: 'test',
    nationalId: '1234567891', naturalOrLegal: 'natural', roles: ['contractor'],
  };
  const first = { contractNumber: 201, area: 80, water };
  const invalid = { contractNumber: 202, area: 90, water: { mode: 'new', fields: { ...meter, branchSize: 0 } } };
  await request('admin', 'POST', '/users', 400, { ...customer, contracts: [first, invalid] });
  assert.equal(await WaterSubscription.countDocuments(), 2);
  assert.equal(await Contract.countDocuments(), 3);
  const { user } = await request('admin', 'POST', '/users', 201, {
    ...customer, contracts: [first, { contractNumber: 202, area: 90 }],
  });
  const owned = await request('admin', 'GET', '?owner=' + user._id, 200);
  assert.equal(owned.pagination.total, 1);
  const branch = owned.subscriptions[0];
  assert.equal(branch.contracts[0].contractNumber, 201);
  const path = '/users/' + user._id + '/contracts';
  const extra = { contractNumber: 203, area: 60 };
  await request('admin', 'POST', path, 409, { ...extra, water: { mode: 'existing', id } });
  await request('admin', 'POST', path, 400, { ...extra, water: invalid.water });
  assert.equal(await Contract.countDocuments({ user: user._id }), 2);
  await request('admin', 'POST', path, 201, { ...extra, water: { mode: 'existing', id: branch._id } });
  const shared = await request('admin', 'GET', '/' + branch._id, 200);
  assert.deepEqual(shared.subscription.contracts.map(c => c.contractNumber), [201, 203]);
  await request('admin', 'POST', path, 201, { ...extra, contractNumber: 204, water });
  assert.equal((await request('admin', 'GET', '?owner=' + user._id, 200)).pagination.total, 2);

  const other = await Street.create({ name: 'دوم', readingOrder: 2 });
  const extraRows = await Contract.insertMany(Array.from({ length: 9 }, (_, i) => ({
    contractNumber: 300 + i, area: 20, user: users.contractor,
  })));
  for (const [i, c] of extraRows.entries()) {
    await WaterSubscription.create({
      contracts: [c._id], street: i === 8 ? other._id : street._id, readingOrder: i + 10, branchSize: 1,
    });
  }
  const orderPath = '/reading-order/' + street.id;
  const route = await request('meterreader', 'GET', orderPath, 200);
  assert.equal(route.subscriptions.length, 12);
  assert.equal(route.subscriptions[0].owner, 'صنعت پیشوا');
  const items = route.subscriptions.map(s => ({ id: s._id, readingOrder: s.readingOrder })).reverse();
  await request('meterreader', 'PUT', orderPath, 403, { items });
  await request('admin', 'PUT', orderPath, 400, { items: [...items, items[0]] });
  await request('admin', 'PUT', orderPath, 409, { items: items.slice(1) });
  const foreign = await WaterSubscription.findOne({ street: other._id });
  await request('admin', 'PUT', orderPath, 409, {
    items: [{ id: foreign.id, readingOrder: foreign.readingOrder }, ...items.slice(1)],
  });
  await request('admin', 'PUT', orderPath, 200, { items });
  await request('admin', 'PUT', orderPath, 409, { items });
  const reordered = await request('admin', 'GET', orderPath, 200);
  assert.deepEqual(reordered.subscriptions.map(s => s._id), items.map(s => s.id));
  assert.deepEqual(reordered.subscriptions.map(s => s.readingOrder), items.map((_, i) => i + 1));
  assert.equal((await WaterSubscription.findById(foreign.id)).readingOrder, foreign.readingOrder);
  const firstPage = await request('admin', 'GET', '?street=' + street.id, 200);
  assert.deepEqual(firstPage.subscriptions.map(s => s._id), items.slice(0, 10).map(s => s.id));
  const readings = '/' + id + '/readings';
  const actual = { readingDate: '1404-02-01', status: 'normal', value: '۱۰۰' };
  const estimate = { readingDate: '1404-02-10', status: 'damaged', isEstimated: true,
    estimatedConsumption: '۵۰', description: 'خرابی' };
  await request('accountant', 'POST', readings, 403, actual);
  await request('meterreader', 'POST', readings, 403, estimate);
  await request('admin', 'POST', readings, 400, { ...estimate, description: ' ' });
  for (const value of [-1, 1.5, '', false, null]) {
    await request('meterreader', 'POST', readings, 400, { ...actual, value });
  }
  await request('meterreader', 'POST', readings, 400, { ...actual, readingDate: '1500-01-01' });
  await request('meterreader', 'POST', readings, 400, { ...actual, createdBy: users.admin });
  await request('meterreader', 'POST', readings, 201, actual);
  await request('meterreader', 'POST', readings, 409, actual);
  await request('admin', 'POST', readings, 201, estimate);
  await request('admin', 'POST', readings, 409, estimate);
  const offline = { status: 'inaccessible', readingDate: '1404-02-20',
    syncKey: users.meterreader + ':' + randomUUID().replaceAll('-', '') };
  const initialVisit = await request('meterreader', 'POST', readings, 201, offline);
  const retry = await request('meterreader', 'POST', readings, 200, offline);
  assert.equal(initialVisit.reading._id, retry.reading._id);
  await request('meterreader', 'POST', readings, 409, { ...offline, status: 'missing' });
  await request('admin', 'POST', readings, 400, offline);
  await request('meterreader', 'POST', readings, 201, { ...actual, readingDate: '1404-01-28', value: 0 });
  const snapshot = await WaterSubscription.findById(id);
  assert.equal(snapshot.latestReading, 100);
  assert.equal(snapshot.latestMeterStatus, 'inaccessible');
  assert.equal(snapshot.averageDailyConsumption, 25);
  await request('meterreader', 'POST', readings, 400, { ...actual, readingDate: '1404-02-25', value: 99 });
  const zero = await request('meterreader', 'POST', readings, 201, { ...actual, readingDate: '1404-02-25' });
  assert.equal(zero.reading.status, 'damaged');
  assert.ok(zero.warning);
  const history = await request('accountant', 'GET', readings, 200);
  assert.equal(history.pagination.total, 5);
  assert.equal(history.readings[1].value, undefined);
  assert.equal(history.readings[2].estimatedConsumption, 50);
  assert.equal(history.readings[3].readingDate, '1404-02-01');
  assert.equal(history.readings[3].createdBy.name, 'مأمور قرائت کنتور');
  assert.equal(history.readings[4].value, 0);
  const jpeg = await sharp({ create: { width: 800, height: 640, channels: 3, background: 'white' } }).jpeg().toBuffer();
  function withPhoto(bytes, confirmed = 'true') {
    const form = new FormData();
    form.append('reading', JSON.stringify({ ...actual, readingDate: '1404-03-04', value: 600 }));
    form.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'meter.jpg');
    form.append('confirmed', confirmed);
    return form;
  }
  await request('meterreader', 'POST', readings, 400, withPhoto(jpeg, 'false'));
  await request('meterreader', 'POST', readings, 400, withPhoto('invalid'));
  await request('meterreader', 'POST', readings, 400, withPhoto(Buffer.alloc(1024 * 1024 + 1)));
  await request('meterreader', 'POST', readings, 400, { ...actual, hasPhoto: true });
  const high = await request('meterreader', 'POST', readings, 201, withPhoto(jpeg));
  assert.equal(high.reading.hasPhoto, true);
  assert.equal(high.reading.photo, undefined);
  const photoPath = readings + '/' + high.reading._id + '/photo';
  assert.deepEqual(await request('accountant', 'GET', photoPath, 200), jpeg);
  await request('employee', 'GET', photoPath, 403);
  await request('admin', 'GET', photoPath.replace(id, branch._id), 404);
  assert.equal(high.reading.assessment.daily, 50);
  assert.equal(high.reading.assessment.alerts.length, 3);
  assert.equal(high.reading.assessment.baseline.averageDailyConsumption, 25);
  assert.match(high.warning, /بیشتر/);
  const updated = await WaterSubscription.findById(id);
  assert.equal(updated.averageDailyConsumption6M, 600 / 14);
  await request('meterreader', 'POST', readings, 201, { ...actual, readingDate: '1404-01-29', value: 20 });
  const saved = await request('admin', 'GET', readings, 200);
  assert.equal(saved.readings[0].hasPhoto, true);
  assert.equal(saved.readings[0].photo, undefined);
  assert.deepEqual(saved.readings[0].assessment, high.reading.assessment);
  assert.equal(saved.readings.at(-2).assessment.alerts.length, 0);
  const alerts = '/water/anomalies';
  const reviewPath = alerts + '/' + high.reading._id + '/review';
  await request('meterreader', 'GET', alerts, 403);
  await request('admin', 'GET', alerts + '?state=invalid', 400);
  const pending = await request('accountant', 'GET', alerts, 200);
  assert.equal(pending.pagination.total, 2);
  assert.equal(pending.anomalies[0].hasPhoto, true);
  assert.equal(pending.anomalies[0].subscription.contracts.length, 2);
  assert.equal(pending.anomalies[0].subscription.contracts[0].user.name, 'صنعت پیشوا');
  assert.equal(pending.anomalies[0].subscription.contracts[0].user.phoneNumber, undefined);
  for (const [kind, expected] of [['high', 1], ['zero', 1], ['low', 0]]) {
    assert.equal((await request('boardmember', 'GET', alerts + '?kind=' + kind, 200)).pagination.total, expected);
  }
  const decision = { decision: 'confirmed', note: ' بازدید شد ', reviewedBy: users.employee };
  await request('accountant', 'POST', reviewPath, 403, decision);
  await request('admin', 'POST', reviewPath, 400, { decision: 'invalid' });
  await request('admin', 'POST', alerts + '/' + saved.readings.at(-1)._id + '/review', 404, decision);
  await request('admin', 'POST', reviewPath, 200, decision);
  await request('superuser', 'POST', reviewPath, 409, { decision: 'dismissed' });
  const confirmed = await request('boardmember', 'GET', alerts + '?state=confirmed', 200);
  assert.equal(confirmed.pagination.total, 1);
  assert.equal(confirmed.anomalies[0].review.reviewedBy._id, String(users.admin));
  assert.equal(confirmed.anomalies[0].review.note, 'بازدید شد');
  assert.equal(confirmed.anomalies[0].value, 600);
  assert.equal((await request('meterreader', 'GET', readings, 200)).readings[0].review, undefined);
  await request('superuser', 'POST', alerts + '/' + zero.reading._id + '/review', 200, { decision: 'dismissed' });
  assert.equal((await request('admin', 'GET', alerts, 200)).pagination.total, 0);
  assert.equal((await request('admin', 'GET', alerts + '?state=all', 200)).pagination.total, 2);
  const latest = (await request('admin', 'GET', readings, 200)).readings[0];
  const endpoint = readings + '/' + latest._id;
  const edit = { action: 'edit', version: latest.__v, readingDate: latest.readingDate, status: 'normal', value: 500 };
  await request('accountant', 'PUT', endpoint, 403, edit);
  await request('meterreader', 'PUT', endpoint, 400, { ...edit, value: 5 });
  await request('meterreader', 'PUT', endpoint, 200, edit);
  await request('admin', 'PUT', endpoint, 409, edit);
  const edited = (await request('admin', 'GET', readings, 200)).readings[0];
  assert.equal(edited.changes[0].before.value, 600);
  assert.equal(edited.changes[0].after.value, 500);
  assert.equal(edited.changes[0].actor._id, String(users.meterreader));
  assert.equal(edited.hasPhoto, true);
  assert.equal((await WaterSubscription.findById(id)).latestReading, 500);
  const cancel = { action: 'cancel', version: edited.__v, reason: 'ثبت اشتباه' };
  await request('meterreader', 'PUT', endpoint, 403, cancel);
  await request('admin', 'PUT', endpoint, 400, { ...cancel, reason: ' ' });
  await request('admin', 'PUT', endpoint, 200, cancel);
  assert.equal((await WaterSubscription.findById(id)).latestReading, 100);
  assert.equal((await request('admin', 'GET', readings, 200)).readings[0].cancelled, true);
  await request('admin', 'POST', readings, 201, { ...actual, readingDate: latest.readingDate, value: 450 });
  const previous = (await request('admin', 'GET', readings, 200)).readings.find(r => r._id === zero.reading._id);
  const previousPath = readings + '/' + previous._id;
  const correction = { ...edit, version: previous.__v, readingDate: previous.readingDate, value: 150 };
  await request('admin', 'PUT', previousPath, 200, correction);
  const recalculated = (await request('admin', 'GET', readings, 200)).readings[0];
  assert.equal(recalculated.assessment.consumption, 300);
  assert.equal(recalculated.changes[0].action, 'recalculate');
  await WaterReading.updateOne({ _id: recalculated._id }, { $set: { activeBill: new mongoose.Types.ObjectId() } });
  await request('superuser', 'PUT', readings + '/' + recalculated._id, 403, { ...cancel, version: recalculated.__v });
  await seedServices();
  const bills = '/' + id + '/bills';
  const previewPath = bills + '/preview';
  await request('meterreader', 'GET', bills, 403);
  const options = await request('admin', 'GET', bills, 200);
  const [a, b, c, d] = options.readings.reverse();
  const period = { fromReading: a.id, toReading: c.id, dueOn: tehranToday() };
  await request('meterreader', 'POST', previewPath, 403, period);
  await request('admin', 'POST', previewPath, 400, { ...period, dueOn: '1400-01-01' });
  await request('admin', 'POST', previewPath, 400, { ...period, toReading: a.id });
  const quote = await request('admin', 'POST', previewPath, 200, period);
  assert.equal(quote.volume, c.value - a.value);
  assert.equal(quote.lines.length, 2);
  assert.equal((await request('admin', 'GET', bills, 200)).bills.length, 0);
  await request('admin', 'POST', bills, 409, { ...period, token: 'stale' });
  const issued = await request('admin', 'POST', bills, 201, { ...period, token: quote.token, total: 1 });
  assert.equal(issued.total, quote.total);
  assert.ok(issued.number);
  await request('admin', 'POST', bills, 409, { ...period, token: quote.token });
  await request('accountant', 'POST', previewPath, 409, { ...period, fromReading: b.id, toReading: d.id });
  const adjacent = { ...period, fromReading: c.id, toReading: d.id };
  const next = await request('accountant', 'POST', previewPath, 200, adjacent);
  assert.equal(next.previousBalance, issued.total);
  const simultaneous = await Promise.all(['accountant', 'admin'].map(role =>
    request(role, 'POST', bills, [201, 409], { ...adjacent, token: next.token })));
  assert.deepEqual(simultaneous.sort(), [201, 409]);
  assert.equal((await request('admin', 'GET', bills, 200)).bills.length, 2);
  const locked = (await request('admin', 'GET', readings, 200)).readings.find(r => r._id === c.id);
  assert.equal(locked.canEdit, false);
  assert.equal(locked.canCancel, false);
});
