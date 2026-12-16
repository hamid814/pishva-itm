import mongoose from 'mongoose';
import { formatJalaliDate, parseJalaliDate } from './date.js';
import { normalizeDigits } from './normalize.js';

export const isId = value => typeof value === 'string' && mongoose.isObjectIdOrHexString(value);

const tehranDay = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function tehranToday() {
  const today = Object.fromEntries(tehranDay.formatToParts().map(part => [part.type, part.value]));
  return [today.year, today.month, today.day].join('-');
}

export function visitDate(value) {
  const date = parseDate(value);
  return date && normalizeDigits(value) <= tehranToday() ? date : null;
}

export function parseDate(value) {
  if (typeof value !== 'string') return null;
  const date = normalizeDigits(value);
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const parsed = parseJalaliDate(date);
  if (!parsed.isValid() || formatJalaliDate(parsed.toDate()) !== date) return null;
  return parsed.toDate();
}

const editable = ['contracts', 'street', 'readingOrder', 'branchSize', 'meterType',
  'meterSerialNumber', 'meterInstallationDate', 'hasShutoffValve'];

export function subscriptionFields(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length ||
      Object.keys(body).some(key => !editable.includes(key))) return null;
  const { contracts, street, meterType, meterSerialNumber, meterInstallationDate, hasShutoffValve } = body;
  if (contracts !== undefined && (!Array.isArray(contracts) || !contracts.length || !contracts.every(isId))) return null;
  if (street !== undefined && !isId(street)) return null;
  if (meterType != null && !['normal', 'smart'].includes(meterType)) return null;
  if (meterSerialNumber != null && typeof meterSerialNumber !== 'string') return null;
  if (hasShutoffValve != null && typeof hasShutoffValve !== 'boolean') return null;
  const fields = { ...body };
  if (meterInstallationDate != null) {
    fields.meterInstallationDate = parseDate(meterInstallationDate);
    if (!fields.meterInstallationDate) return null;
  }
  return fields;
}
