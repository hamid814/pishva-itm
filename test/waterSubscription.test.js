import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Contract from '../src/models/Contract.js';
import Street from '../src/models/Street.js';
import WaterSubscription from '../src/models/WaterSubscription.js';

const id = () => new mongoose.Types.ObjectId();
const owner = id();
const street = id();
const contracts = [id(), id()];
const base = { contracts, street, readingOrder: '۲', branchSize: '۰٫۵' };
const query = rows => ({ select: () => ({ lean: async () => rows }) });

function references(t, owners = [owner, owner]) {
  t.mock.method(Street, 'exists', async filter => filter._id.equals(street) ? { _id: street } : null);
  t.mock.method(Contract, 'find', filter => query(owners.map((user, i) => ({
    user, _id: filter._id.$in[i],
  }))));
}

test('one shared branch supports missing meter and no initial reading', async t => {
  references(t);
  const water = new WaterSubscription(base);
  await water.validate();
  assert.equal(water.branchSize, 0.5);
  assert.equal(water.readingOrder, 2);
  assert.equal(water.latestReading, undefined);
  assert.equal(water.connectionStatus, null);
  assert.ok(WaterSubscription.schema.indexes().some(([keys, options]) =>
    keys.contracts === 1 && options.unique && Object.keys(keys).length === 1));
});

test('requires distinct existing contracts from one owner', async t => {
  const owners = [owner, id()];
  references(t, owners);
  const invalid = values => assert.rejects(new WaterSubscription({ ...base, contracts: values }).validate(),
    error => !!error.errors?.contracts);
  await invalid(contracts);
  owners.pop();
  await invalid(contracts);
  await invalid([]);
  await invalid([contracts[0], contracts[0]]);
  await new WaterSubscription({ ...base, contracts: [contracts[0]] }).validate();
});

test('contracts can join but cannot be replaced', async t => {
  references(t);
  t.mock.method(WaterSubscription, 'findById', () => query({ contracts: [contracts[0]] }));
  const water = WaterSubscription.hydrate({
    _id: id(), street, readingOrder: 2, branchSize: 0.5, contracts: [contracts[0]],
  });
  water.contracts = [contracts[1]];
  await assert.rejects(water.validate(), error => !!error.errors?.contracts);
  water.contracts = contracts;
  await water.validate();
});

test('validates street on both documents and keeps older contracts valid', async t => {
  references(t);
  const contract = new Contract({ user: owner, area: 20, contractNumber: 14 });
  await contract.validate();
  contract.street = id();
  await assert.rejects(contract.validate(), error => !!error.errors?.street);
  for (const fields of [{ street: id() }, { street: null }, { readingOrder: 0 }, { branchSize: 0 },
    { latestReading: 1.5 }, { averageDailyConsumption: -1 }, { events: [{ date: new Date() }] }]) {
    await assert.rejects(new WaterSubscription({ ...base, ...fields }).validate(), { name: 'ValidationError' });
  }
});

test('smart meter requires serial, installation date and an explicit valve choice', async t => {
  references(t);
  const water = new WaterSubscription({ ...base, meterType: 'smart' });
  await assert.rejects(water.validate(), error =>
    ['meterSerialNumber', 'meterInstallationDate', 'hasShutoffValve'].every(key => error.errors[key]));
  water.set({ meterSerialNumber: '001', meterInstallationDate: new Date(), hasShutoffValve: false });
  await water.validate();
  water.meterType = 'normal';
  await assert.rejects(water.validate(), error => !!error.errors?.hasShutoffValve);
});

test('connection state uses effective date independently of meter and entry order', async t => {
  references(t);
  const water = new WaterSubscription({
    ...base, meterType: 'normal', latestMeterStatus: 'damaged',
    connectionHistory: [
      { status: 'disconnected', date: '2026-03-05', createdBy: owner },
      { status: 'connected', date: '2026-03-02', createdBy: owner },
    ],
  });
  await water.validate();
  assert.equal(water.connectionStatus, 'disconnected');
  assert.equal(water.latestMeterStatus, 'damaged');
});
