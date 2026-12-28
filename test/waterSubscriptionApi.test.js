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
    const endpoint = path.startsWith('/roles') || path.startsWith('/cheques') || path.startsWith('/receipts/') || path.startsWith('/bank-accounts') || path.startsWith('/system-settings') || path.startsWith('/charge/') || path.startsWith('/bills') || path.startsWith('/contracts') || path.startsWith('/users') || path.startsWith('/water/')
      || path.startsWith('/contractors/') ? path : '/water/subscriptions' + path;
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
  await request('admin', 'GET', '/charge/tariffs', 403);
  await request('admin', 'POST', '/charge/tariffs', 403, {});
  await request('admin', 'PUT', '/system-settings/charge', 403, {});
  const chargeRates = await request('superuser', 'GET', '/charge/tariffs', 200);
  assert.deepEqual(chargeRates.tariffs, []);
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
  const mistaken = await request('admin', 'POST', '', 201, fields);
  const listedBranch = (await request('admin', 'GET', '', 200)).subscriptions[0];
  const deletion = { updatedAt: listedBranch.updatedAt };
  const catalog = await request('superuser', 'GET', '/roles', 200);
  const grant = 'water.subscriptions.delete';
  assert.ok(catalog.permissions.includes(grant));
  const adminRole = catalog.roles.find(r => r.code === 'admin');
  const otherRole = catalog.roles.find(r => r.code === 'accountant');
  await request('superuser', 'PUT', '/roles/' + otherRole._id, 403,
    { ...otherRole, permissions: [...otherRole.permissions, grant] });
  assert.deepEqual(catalog.roles.filter(r => r.permissions.includes(grant)).map(r => r.code), ['superuser']);
  await request('superuser', 'PUT', '/roles/' + adminRole._id, 403,
    { ...adminRole, permissions: [...adminRole.permissions, grant] });
  await Role.updateOne({ code: 'admin' }, { $addToSet: { permissions: grant } });
  await request('admin', 'DELETE', '/' + mistaken.id, 403, deletion);
  await Role.updateOne({ code: 'admin' }, { $pull: { permissions: grant } });
  for (const role of ['admin', 'accountant', 'meterreader', 'employee']) {
    await request(role, 'DELETE', '/' + mistaken.id, 403, deletion);
  }
  await request('superuser', 'DELETE', '/' + mistaken.id, 409, { updatedAt: 'stale' });
  await request('superuser', 'DELETE', '/' + mistaken.id, 200, deletion);
  await request('admin', 'GET', '/' + mistaken.id, 404);
  const archived = await mongoose.model('DeletedWaterSubscription').findOne({ deletedBy: users.superuser });
  assert.equal(String(archived.subscription._id), mistaken.id);
  assert.equal(archived.subscription.contracts.length, 2);
  const { id } = await request('admin', 'POST', '', 201, fields);
  await request('meterreader', 'GET', '/water/reports', 403);
  const overview = await request('accountant', 'GET', '/water/reports', 200);
  assert.equal(overview.totals.branches, 1);
  assert.equal(overview.totals.shared, 1);
  assert.equal(overview.totals.smart, 1);
  assert.equal(overview.totals.unserved, 1);
  assert.deepEqual(overview.sizes, [{ size: 0.5, count: 1 }]);
  await request('admin', 'GET', '/water/reports?street=bad', 400);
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
  // These actors assign the contractor role or select a destination for payments.
  await Role.updateMany({ code: { $in: ['admin', 'accountant'] } },
    { $addToSet: { permissions: 'companyAccounts.read' } });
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
  const tryDelete = async () => {
    const { subscription } = await request('admin', 'GET', '/' + id, 200);
    return request('superuser', 'DELETE', '/' + id, 409, { updatedAt: subscription.updatedAt });
  };
  assert.match((await tryDelete()).message, /قرائت/);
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
  assert.equal(zero.reading.status, 'normal');
  assert.equal((await WaterSubscription.findById(id)).latestMeterStatus, 'normal');
  assert.match(zero.warning, /صفر/);
  assert.doesNotMatch(zero.warning, /خراب/);
  const progressUrl = '/water/reports/readings?from=1404-02-01&to=1404-02-20';
  await request('meterreader', 'GET', progressUrl, 403);
  const progress = await request('admin', 'GET', progressUrl, 200);
  assert.equal(progress.rows.find(r => r.id === id).visits.length, 3);
  assert.equal(progress.agents.reduce((n, a) => n + a.inaccessible, 0), 1);
  assert.equal(progress.agents.reduce((n, a) => n + a.estimates, 0), 1);
  assert.equal(progress.streets.reduce((n, s) => n + s.read, 0), 1);
  const financeUrl = '/water/reports/financial';
  await request('meterreader', 'GET', financeUrl, 403);
  await request('admin', 'GET', financeUrl + '?from=1405-01-02&to=1405-01-01', 400);
  const uncovered = await request('accountant', 'GET', financeUrl, 200);
  assert.equal(uncovered.unbilled.filter(b => b.id === id).length, 1);
  assert.equal(uncovered.totals.issued, 0);
  const usageUrl = '/water/reports/consumption?from=1404-01-29&to=1404-02-20';
  await request('meterreader', 'GET', usageUrl, 403);
  await request('admin', 'GET', '/water/reports/consumption?from=1404-02-30&to=1404-01-01', 400);
  const usageReport = await request('accountant', 'GET', usageUrl, 200);
  const sharedUsage = usageReport.rows.filter(r => r.id === id);
  assert.equal(sharedUsage.length, 1);
  assert.equal(sharedUsage[0].contracts.length, 2);
  assert.equal(sharedUsage[0].volume, 75);
  assert.equal(sharedUsage[0].covered, 3);
  assert.equal(sharedUsage[0].previous, 25);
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
  const split = saved.readings.find(r => r.readingDate === '1404-02-01');
  assert.equal(split.assessment.consumption, 80);
  assert.equal(split.assessment.days, 3);
  assert.equal(split.assessment.baseline.averageDailyConsumption, 20);
  assert.equal(split.changes.at(-1).action, 'recalculate');
  assert.equal(split.changes.at(-1).before.assessment.consumption, 100);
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
  assert.match((await tryDelete()).message, /قبض/);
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
  await request('meterreader', 'GET', '/bills', 403);
  await request('admin', 'GET', '/bills?page=-1', 400);
  const found = await request('accountant', 'GET', '/bills?status=issued&service=water&search=۱۰۱', 200);
  assert.equal(found.total, 2);
  assert.equal((await request('admin', 'GET', '/bills?search=پیشوا', 200)).total, 2);
  const target = '/bills/' + found.bills.find(row => row.number === issued.number)._id;
  const info = (await request('accountant', 'GET', target, 200)).bill;
  assert.equal(info.lines[0].contracts.length, 2);
  assert.equal(info.contractor.name, 'صنعت پیشوا');
  const reason = { reason: 'اصلاح دوره' };
  await request('accountant', 'POST', target + '/cancel', 403, reason);
  await request('admin', 'POST', target + '/cancel', 400, { reason: ' ' });
  await request('admin', 'POST', target + '/cancel', 200, reason);
  await request('admin', 'POST', target + '/cancel', 409, reason);
  const cancelledBill = (await request('admin', 'GET', target, 200)).bill;
  const cancelledReport = await request('admin', 'GET', financeUrl, 200);
  assert.equal(cancelledReport.invoices.find(b => b.number === issued.number).cancelled, true);
  assert.equal(cancelledBill.cancellation.reason, reason.reason);
  assert.equal(cancelledBill.cancellation.by._id, String(users.admin));
  assert.equal((await WaterReading.findById(a.id)).activeBill, null);
  const neighbor = found.bills.find(row => row.number !== issued.number);
  assert.equal(String((await WaterReading.findById(c.id)).activeBill), neighbor._id);
  const replacement = await request('admin', 'POST', previewPath, 200, period);
  assert.equal(replacement.previousBalance, next.total);
  await request('admin', 'POST', bills, 201, { ...period, token: replacement.token });
  await request('superuser', 'POST', '/bills/' + neighbor._id + '/cancel', 200, reason);
  assert.ok((await WaterReading.findById(c.id)).activeBill);
  assert.equal((await request('admin', 'GET', '/bills?status=cancelled', 200)).total, 2);

  const smart = '/water/smart-bills/';
  const accountsPath = '/bank-accounts';
  const bankInput = { bank: 'نمونه', title: 'شرکت', accountNumber: '۰۰۱۲۳', isActive: true };
  await request('accountant', 'GET', accountsPath, 403);
  await request('admin', 'POST', accountsPath, 403, bankInput);
  const addedAccount = await request('superuser', 'POST', accountsPath, 201, bankInput);
  await request('superuser', 'POST', accountsPath, 409, { ...bankInput, accountNumber: '00123' });
  const accountUrl = accountsPath + '/' + addedAccount.id;
  await request('superuser', 'PUT', accountUrl, 200, { ...bankInput, isActive: false, __v: 0 });
  await request('superuser', 'PUT', accountUrl, 409, { ...bankInput, __v: 0 });
  assert.equal((await request('superuser', 'GET', accountsPath, 200)).accounts[0].isActive, false);
  const system = '/system-settings';
  await request('admin', 'GET', system, 403);
  await request('accountant', 'PUT', system, 403, {});
  const prefs = (await request('superuser', 'GET', system, 200)).preferences;
  await request('superuser', 'PUT', system, 400, { ...prefs, minReadings: 1 });
  await request('superuser', 'PUT', system, 200, { ...prefs, dueDays: '۰', managerApproval: true });
  assert.equal((await request('admin', 'GET', smart + 'rules', 200)).defaultDueOn, tehranToday());
  assert.equal((await request('admin', 'GET', bills, 200)).defaultDueOn, tehranToday());
  const group = await WaterSubscription.find({ contracts: { $in: extraRows.slice(0, 2).map(c => c._id) } });
  const payload = { dueOn: tehranToday(), items: group.map(r => ({ id: r.id })) };
  await request('meterreader', 'POST', smart + 'preview', 403, payload);
  await request('accountant', 'PUT', smart + 'rules', 403, { minDays: 1, minAmount: 0 });
  await request('superuser', 'PUT', smart + 'rules', 400, { minDays: -1, minAmount: 0 });
  const receipts = '/bills/' + (await request('admin', 'GET', bills, 200)).bills.find(b => b.status === 'issued')._id + '/payments';
  const receipt = { account: addedAccount.id, tracking: '-', method: 'pos', amount: '۱۰۰',
    requestId: randomUUID(), receivedOn: tehranToday() };
  await request('meterreader', 'GET', receipts, 403);
  await request('accountant', 'POST', receipts, 400, receipt);
  await request('superuser', 'PUT', accountUrl, 200, { ...bankInput, __v: 1 });
  const received = await request('accountant', 'POST', receipts, 201, receipt);
  assert.equal(received.status, 'pending');
  await request('accountant', 'POST', receipts, 409, receipt);
  const paymentReviewPath = receipts + '/' + received.id;
  await request('accountant', 'POST', paymentReviewPath, 403, { action: 'approve' });
  await request('admin', 'POST', paymentReviewPath, 200, { action: 'approve' });
  const allocationUrl = paymentReviewPath + '/allocate';
  const fifo = await request('accountant', 'POST', allocationUrl, 200, { action: 'preview', mode: 'fifo' });
  assert.equal(fifo.remaining, 0);
  const applyFifo = { action: 'apply', mode: 'fifo', token: fifo.token };
  await request('accountant', 'POST', allocationUrl, 200, applyFifo);
  await request('accountant', 'POST', allocationUrl, [400, 409], applyFifo);
  const billed = '/bills/' + fifo.rows[0].bill;
  assert.equal((await request('admin', 'GET', billed, 200)).bill.paid, 100);
  await request('superuser', 'POST', paymentReviewPath, 409, { action: 'cancel', ...reason });
  const undo = await request('superuser', 'POST', allocationUrl, 200, { action: 'preview', mode: 'reverse' });
  await request('superuser', 'POST', allocationUrl, 200, { action: 'apply', mode: 'reverse', token: undo.token });
  assert.equal((await request('admin', 'GET', billed, 200)).bill.paid, 0);
  await request('admin', 'POST', receipts.replace('/payments', '/cancel'), 409, reason);
  await request('superuser', 'POST', paymentReviewPath, 200, { action: 'cancel', ...reason });
  assert.equal((await request('admin', 'GET', receipts, 200)).payments[0].status, 'cancelled');
  const mine = await request('contractor', 'GET', '/receipts/mine', 200);
  const payableBill = mine.bills.find(b => ['issued', 'partial'].includes(b.status) && b.total > b.paid);
  assert.ok(payableBill.lines[0].serviceTitle);
  const ownPath = '/receipts/bills/' + payableBill._id;
  const personalBill = (await request('contractor', 'GET', ownPath, 200)).bill;
  assert.equal(personalBill.number, payableBill.number);
  assert.equal(personalBill.issuedBy, undefined);
  assert.ok(personalBill.lines[0].contracts[0].contractNumber);
  const filePath = '/contractors/me/file';
  await request('admin', 'GET', filePath, 403);
  await request('contractor', 'GET', '/users/' + users.contractor + '/file', 403);
  const file = await request('contractor', 'GET', filePath + '?id=' + users.admin, 200);
  assert.equal(file.owner._id, String(users.contractor));
  assert.equal(file.owner.password, undefined);
  assert.deepEqual(file.bills.map(b => b._id), mine.bills.map(b => b._id));
  assert.ok(file.bills.every(b => b.status !== 'draft' && !b.issuedBy && b.lines[0]._id));
  assert.deepEqual(file.payments.map(p => p._id).sort(), mine.receipts.map(p => p._id).sort());
  assert.ok(file.payments.every(p => !p.createdBy && !p.review && !p.destination));
  const ownedIds = (await Contract.find({ user: users.contractor })).map(c => String(c._id)).sort();
  assert.deepEqual(file.contracts.map(c => c._id).sort(), ownedIds);
  assert.ok(file.subscriptions.length && file.subscriptions.every(s => s.contracts.every(id => ownedIds.includes(id))));
  assert.ok(file.meterReadings.length >= 2);
  for (const row of file.meterReadings) {
    assert.ok(file.subscriptions.some(s => s._id === row.subscription));
    assert.deepEqual(Object.keys(row).sort(), ['readingDate', 'subscription', 'value']);
    assert.ok(Number.isFinite(row.value));
  }
  await request('admin', 'GET', ownPath, 403);
  assert.ok(mine.receipts.some(r => r.status === 'cancelled'));
  const upload = withPhoto(jpeg);
  upload.set('reading', JSON.stringify({ ...receipt, requestId: randomUUID() }));
  const proof = await request('contractor', 'POST', ownPath, 201, upload);
  const sent = (await request('contractor', 'GET', '/receipts/mine', 200)).receipts.find(r => r._id === proof.id);
  assert.equal(sent.bill._id, payableBill._id);
  assert.equal(sent.receiptPhoto, undefined);
  assert.equal(proof.status, 'review');
  const proofPath = '/receipts/' + proof.id;
  await request('contractor', 'GET', '/receipts/inbox', 403);
  assert.equal((await request('accountant', 'GET', '/receipts/inbox', 200)).receipts[0].receiptPhoto, undefined);
  assert.deepEqual(await request('accountant', 'GET', proofPath + '/photo', 200), jpeg);
  const reviewed = await request('accountant', 'POST', proofPath + '/review', 200, { action: 'accept' });
  assert.equal(reviewed.status, 'pending');
  await request('accountant', 'POST', proofPath + '/review', 409, { action: 'accept' });
  const chequePayment = await request('accountant', 'POST', receipts, 201, {
    ...receipt, requestId: randomUUID(), method: 'cheque',
    cheques: [{ number: 'A', amount: 40, dueOn: tehranToday() }, { number: 'B', amount: 60, dueOn: tehranToday() }],
  });
  const chequePath = receipts + '/' + chequePayment.id;
  await request('admin', 'POST', chequePath, 200, { action: 'approve' });
  const chequePlan = await request('accountant', 'POST', chequePath + '/allocate', 200, { action: 'preview', mode: 'fifo' });
  await request('accountant', 'POST', chequePath + '/allocate', 200, { action: 'apply', mode: 'fifo', token: chequePlan.token });
  await request('contractor', 'GET', '/cheques', 403);
  const getCheque = async number => (await request('accountant', 'GET', '/cheques', 200)).cheques.find(c => c.number === number);
  const firstCheque = await getCheque('A');
  const chequeUrl = '/cheques/' + chequePayment.id + '/';
  const bounce = { action: 'return', reason: 'کسری موجودی', version: firstCheque.version };
  await request('accountant', 'POST', chequeUrl + firstCheque._id, 200, bounce);
  await request('accountant', 'POST', chequeUrl + firstCheque._id, 409, bounce);
  assert.equal((await getCheque('A')).status, 'returned');
  const secondCheque = await getCheque('B');
  const clearUrl = chequeUrl + secondCheque._id;
  const clear = { action: 'clear', version: secondCheque.version };
  await request('accountant', 'POST', clearUrl, 400, clear);
  const otherBank = await request('superuser', 'POST', accountsPath, 201,
    { ...bankInput, accountNumber: '00987', isActive: false });
  const clearance = { ...clear, account: otherBank.id, clearedOn: tehranToday() };
  await request('accountant', 'POST', clearUrl, 400, clearance);
  await request('superuser', 'PUT', accountsPath + '/' + otherBank.id, 200,
    { ...bankInput, accountNumber: '00987', __v: 0 });
  for (const clearedOn of ['', '1400-01-01', '1499-01-01']) {
    await request('accountant', 'POST', clearUrl, 400, { ...clearance, clearedOn });
  }
  await request('accountant', 'POST', clearUrl, 200, clearance);
  const cleared = await getCheque('B');
  assert.equal(cleared.clearance.account, otherBank.id);
  assert.equal(cleared.clearance.accountNumber, '00987');
  assert.equal(cleared.clearance.date, tehranToday());
  assert.equal((await getCheque('B')).status, 'cleared');
  assert.equal((await request('admin', 'GET', billed, 200)).bill.paid, 60);
  const afterReturn = await request('accountant', 'GET', financeUrl + '?from=' + tehranToday(), 200);
  assert.equal(afterReturn.totals.paid, 60);
  assert.equal(afterReturn.totals.debt, afterReturn.totals.issued - 60);
  const checkGroup = async () => (await request('admin', 'POST', smart + 'preview', 200, payload)).results;
  assert.ok((await checkGroup()).every(r => r.message && !r.token));
  for (const sub of group) {
    sub.meterType = 'normal';
    sub.connectionHistory.push({ ...change, date: new Date(), createdBy: users.admin });
    await sub.save();
    for (const [day, value] of [['01', 10], ['11', 20], ['21', 30]]) {
      await request('meterreader', 'POST', '/' + sub.id + '/readings', 201,
        { status: 'normal', readingDate: '1404-03-' + day, value });
    }
  }
  const setRules = (minDays, minAmount) => request('superuser', 'PUT', smart + 'rules', 200, { minDays, minAmount });
  await setRules(11, 0);
  assert.ok((await checkGroup()).every(r => !r.token));
  await setRules(10, 999999999);
  assert.ok((await checkGroup()).every(r => !r.token));
  await setRules('۱۰', '۰');
  const batch = await checkGroup();
  assert.ok(batch.every(r => r.days === 10 && r.volume === 10 && r.token), JSON.stringify(batch));
  const sendBatch = async () => (await request('accountant', 'POST', smart + 'issue', 200,
    { ...payload, items: batch.map(({ id, token }) => ({ id, token })) })).results;
  await setRules(5, 0);
  assert.ok((await sendBatch()).every(r => r.message && !r.number));
  await setRules(10, 0);
  assert.ok((await sendBatch()).every(r => r.number));
  assert.ok((await sendBatch()).every(r => !r.number));
  // A single excess payment can settle several bills, with a trace on the receiving bill.
  {
    const before = await request('accountant', 'GET', receipts, 200);
    const debt = before.bills.reduce((sum, b) => sum + b.total - b.paid, 0);
    const destination = before.bills.find(b => !receipts.includes(b._id));
    assert.ok(destination);
    const extra = { ...receipt, amount: debt + 250, tracking: 'cross-bill', requestId: randomUUID() };
    assert.equal((await request('admin', 'POST', receipts, 409, extra)).excess, true);
    const paid = await request('admin', 'POST', receipts, 201, { ...extra, confirmExcess: true });
    const url = receipts + '/' + paid.id + '/allocate';
    const preview = await request('admin', 'POST', url, 200, { action: 'preview', mode: 'fifo' });
    assert.equal(preview.remaining, 250);
    const results = await Promise.all(['admin', 'accountant'].map(role => request(role, 'POST', url,
      [200, 400, 409], { action: 'apply', mode: 'fifo', token: preview.token })));
    assert.equal(results.filter(status => status === 200).length, 1);
    const dest = '/bills/' + destination._id;
    const history = await request('admin', 'GET', dest + '/payments', 200);
    assert.equal(history.credit, before.credit + 250);
    assert.equal(history.transfers.find(t => t.tracking === 'cross-bill').rows.reduce((s, r) => s + r.amount, 0),
      destination.total - destination.paid);
    assert.equal((await request('admin', 'GET', dest, 200)).bill.status, 'paid');
    await request('accountant', 'POST', url, 403, { action: 'preview', mode: 'reverse' });
    const undo = await request('superuser', 'POST', url, 200, { action: 'preview', mode: 'reverse' });
    await request('superuser', 'POST', url, 200, { action: 'apply', mode: 'reverse', token: undo.token });
    await request('superuser', 'POST', receipts + '/' + paid.id, 200, { action: 'cancel', ...reason });
    const after = await request('accountant', 'GET', receipts, 200);
    assert.equal(after.credit, before.credit);
    assert.deepEqual(after.bills.map(b => [b._id, b.paid, b.status]), before.bills.map(b => [b._id, b.paid, b.status]));
  }
  for (const [day, value] of [['01', 40], ['11', 50]]) {
    await request('meterreader', 'POST', '/' + group[0].id + '/readings', 201,
      { status: 'normal', readingDate: '1404-04-' + day, value });
  }
  const config = await request('superuser', 'GET', system, 200);
  assert.equal(config.rules.minDays, 10);
  assert.ok(config.history.some(h => h.preferences?.managerApproval));
  assert.ok(config.history.some(h => h.rules?.minDays === 10));
  const continued = await checkGroup();
  assert.equal(continued[0].start, '1404-03-21');
  assert.equal(continued[0].volume, 20);
  assert.ok(continued[1].message);

  {
  const base = '/' + group[0].id;
  await request('admin', 'POST', base + '/readings', 201, { ...estimate, readingDate: '1404-04-21' });
  const path = base + '/bills';
  const choices = await request('admin', 'GET', path, 200);
  const provisional = { fromReading: choices.readings[0].id, toReading: choices.estimates[0].id, dueOn: tehranToday() };
  await request('admin', 'POST', path + '/preview', 400, { ...provisional, fromReading: choices.readings[1].id });
  const price = await request('admin', 'POST', path + '/preview', 200, provisional);
  assert.equal(price.volume, 50);
  assert.ok(price.lines.every(l => l.isEstimated));
  const saved = await request('admin', 'POST', path, 201, { ...provisional, token: price.token });
  await request('admin', 'POST', path + '/preview', 409, provisional);
  const record = (await request('admin', 'GET', path, 200)).bills.find(row => row.number === saved.number);
  assert.equal(record.isEstimated, true);
  await request('meterreader', 'POST', base + '/readings', 201,
    { status: 'normal', readingDate: '1404-04-25', value: 60 });
  const actualEnd = (await request('admin', 'GET', path, 200)).readings[0];
  const settlement = { ...provisional, toReading: actualEnd.id };
  const net = await request('admin', 'POST', path + '/preview', 200, settlement);
  assert.equal(net.settlement.number, saved.number);
  assert.ok(net.total < 0);
  const adjustment = await request('admin', 'POST', path, 201, { ...settlement, token: net.token });
  await request('admin', 'POST', path + '/preview', 409, settlement);
  await request('admin', 'POST', '/bills/' + record._id + '/cancel', 409, reason);
  const adjusted = (await request('admin', 'GET', path, 200)).bills.find(row => row.number === adjustment.number);
  await request('admin', 'POST', '/bills/' + adjusted._id + '/cancel', 200, reason);
  await request('admin', 'POST', path + '/preview', 200, settlement);
  await request('admin', 'POST', '/bills/' + record._id + '/cancel', 200, reason);
  await request('admin', 'POST', path + '/preview', 200, provisional);
  }

  const removeContract = async (number, status, role = 'superuser') => {
    const list = await request(role, 'GET', '/contracts?search=' + number, 200);
    const row = list.contracts.find(c => c.contractNumber === number);
    assert.equal(row.canDelete, role === 'superuser');
    return request(role, 'DELETE', '/contracts/' + number, status, { id: row._id, updatedAt: row.updatedAt });
  };
  await removeContract(201, 409);
  await removeContract(202, 403, 'admin');
  assert.equal((await removeContract(202, 200)).last, false);
  await request('superuser', 'PUT', '/users/' + user._id, 409, { roles: ['employee'] });
  const created = await request('superuser', 'POST', '/users', 201, {
    ...customer, phoneNumber: '09121112233', nationalId: '0084575948',
    contracts: [{ contractNumber: 801, area: 50 }],
  });
  const editPath = '/users/' + created.user._id;
  assert.equal((await removeContract(801, 200)).last, true);
  await request('superuser', 'PUT', editPath, 200, { contracts: [{ contractNumber: 802, area: 50 }] });
  await removeContract(802, 200);
  await User.collection.updateOne({ _id: new mongoose.Types.ObjectId(created.user._id) },
    { $set: { contractNumber: 803, area: 60 } });
  assert.equal((await removeContract(803, 200)).last, true);
  assert.equal((await User.findById(created.user._id)).phoneNumber, '09121112233');
  const reset = editPath + '/reset-password';
  const temporary = { password: 'temporary-123' };
  await request('employee', 'POST', reset, 403, temporary);
  await request('admin', 'POST', '/users/' + users.superuser + '/reset-password', 403, temporary);
  const employeeRole = roles.find(r => r.code === 'employee')._id;
  await User.updateOne({ _id: created.user._id }, { $addToSet: { roles: employeeRole } });
  await request('admin', 'POST', reset, 403, temporary);
  await User.updateOne({ _id: created.user._id }, { $pull: { roles: employeeRole } });
  await request('admin', 'POST', reset, 200, temporary);
  const account = await User.findById(created.user._id).select('+password');
  assert.equal(account.isFirstLogin, true);
  assert.ok(await account.matchPassword(temporary.password));
  const previousExpiry = process.env.JWT_EXPIRE;
  process.env.JWT_EXPIRE = '1h';
  t.after(() => {
    if (previousExpiry === undefined) delete process.env.JWT_EXPIRE;
    else process.env.JWT_EXPIRE = previousExpiry;
  });
  const auth = (path, token, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/auth/' + path, {
    method: body ? 'POST' : 'GET', headers: { Cookie: 'token=' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal((await auth('profile', jwt.sign({ id: account.id }, process.env.JWT_SECRET))).status, 401);
  const login = await auth('login', '', { phoneNumber: account.phoneNumber, ...temporary });
  assert.equal((await login.json()).user.isFirstLogin, true);
  const token = login.headers.get('set-cookie').split(';')[0].slice(6);
  assert.equal((await auth('profile', token)).status, 403);
  const changed = await auth('change-password', token, { currentPassword: temporary.password, newPassword: 'new-private-123' });
  assert.equal((await changed.json()).user.isFirstLogin, false);
  assert.equal((await auth('profile', token)).status, 401);
  assert.equal((await auth('profile', changed.headers.get('set-cookie').split(';')[0].slice(6))).status, 200);
  const changedOwner = await request('superuser', 'PUT', editPath, 200, { roles: ['employee'] });
  await request('admin', 'POST', reset, 403, temporary);
  await request('superuser', 'POST', reset, 200, temporary);
  assert.deepEqual(changedOwner.user.roles, ['employee']);
  const charged = await Contract.create({ user: user._id, contractNumber: 804, area: 50 });
  const charge = await mongoose.model('Service').create({
    code: 'other', title: 'خدمت آزمایشی', unit: 'مترمربع', sourceType: 'Contract',
  });
  await mongoose.model('Bill').create({ contractor: user._id, issuedBy: users.admin, status: 'issued',
    issuedOn: tehranToday(), dueOn: tehranToday(),
    lines: [{ service: charge._id, sourceId: charged._id, quantity: 50, rate: 100, amount: 5000 }] });
  assert.match((await removeContract(804, 409)).message, /قبض/);

  // A later billed reading keeps its number and lock, but its interval changes.
  const billedReading = await WaterReading.findById(recalculated._id).lean();
  assert.ok(billedReading.activeBill);
  await request('admin', 'POST', alerts + '/' + billedReading._id + '/review', 200, decision);
  const insert = { ...actual, readingDate: '1404-03-01', value: 300 };
  const failCommit = t.mock.method(WaterSubscription, 'updateOne', async () => ({ matchedCount: 0 }));
  await request('meterreader', 'POST', readings, 409, insert);
  failCommit.mock.restore();
  const restored = await WaterReading.findById(billedReading._id).lean();
  assert.equal(restored.review.decision, 'confirmed');
  assert.deepEqual(restored.assessment, billedReading.assessment);
  assert.deepEqual(restored.changes, billedReading.changes);
  await request('meterreader', 'POST', readings, 201, insert);
  const refreshed = await WaterReading.findById(billedReading._id).select('+archivedReviews').lean();
  assert.equal(refreshed.value, billedReading.value);
  assert.ok(refreshed.activeBill.equals(billedReading.activeBill));
  assert.equal(refreshed.assessment.consumption, 150);
  assert.equal(refreshed.assessment.days, 3);
  assert.equal(refreshed.review, undefined);
  assert.equal(refreshed.archivedReviews.at(-1).review.decision, 'confirmed');
  assert.equal(refreshed.changes.at(-1).action, 'recalculate');
});
