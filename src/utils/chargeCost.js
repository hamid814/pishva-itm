import moment from 'moment-jalaali';
import { normalizeDigits } from './normalize.js';

const format = 'jYYYY-jMM-jDD';
const parse = value => moment.utc(value, format, true);
const nextYear = year => String(Number(year) + 1).padStart(4, '0') + '-01-01';
const min = (a, b) => a < b ? a : b;
const max = (a, b) => a > b ? a : b;
const active = ['issued', 'partial', 'paid'];

function check(ok, message) {
  if (!ok) throw new RangeError(message);
}

function id(value) {
  const key = String(value ?? '');
  check(/^[a-f\d]{24}$/i.test(key), 'شناسه معتبر نیست.');
  return key.toLowerCase();
}

function date(raw) {
  check(typeof raw === 'string', 'تاریخ شمسی معتبر نیست.');
  const value = normalizeDigits(raw).trim();
  check(/^\d{4}-\d\d-\d\d$/.test(value) && Number(value.slice(0, 4)) < 3178 &&
    parse(value).format(format) === value,
    'تاریخ شمسی معتبر نیست.');
  return value;
}

function next(value) {
  const end = parse(value).add(1, 'day');
  check(end.jYear() < 3178, 'پایان بازه خارج از محدوده تقویم شمسی است.');
  return end.format(format);
}

function money(value) {
  check(Number.isSafeInteger(value) && value >= 0, 'مبلغ ریالی نامعتبر یا خارج از محدوده است.');
  return value;
}

function areaUnits(area) {
  const [whole, fraction = ''] = String(area).split('.');
  check(typeof area === 'number' && area > 0 && /^\d+(\.\d{1,2})?$/.test(String(area)),
    'مساحت زمین باید مثبت و حداکثر دو رقم اعشار باشد.');
  return BigInt(whole + fraction.padEnd(2, '0'));
}

function fraction(n, d) {
  let a = n, b = d;
  while (b) [a, b] = [b, a % b];
  return { numerator: String(n / a), denominator: String(d / a) };
}

// Each segment belongs to one Jalali year. All internal ranges are [start, end).
function factor(start, end, method) {
  const cursor = parse(start);
  const days = parse(end).diff(cursor, 'days');
  if (method === 'daily') {
    return { days, n: BigInt(days), d: moment.jIsLeapYear(cursor.jYear()) ? 366n : 365n };
  }
  const common = 29n * 30n * 31n;
  let n = 0n;
  for (let left = days; left > 0;) {
    const length = moment.jDaysInMonth(cursor.jYear(), cursor.jMonth());
    const count = Math.min(left, length - cursor.jDate() + 1);
    n += BigInt(count) * (common / BigInt(length));
    cursor.add(count, 'days');
    left -= count;
  }
  return { days, n, d: common * 12n };
}

function segmentLines(context, tariff, start, end) {
  const { contractId, owner, ownershipId, area, calculationMethod, roundingUnit, services } = context;
  const { days, n, d } = factor(start, end, calculationMethod);
  const annualFixedAmount = money(tariff.fixedAmount);
  const annualRate = money(tariff.ratePerSquareMeter);
  check(typeof tariff.title === 'string' && tariff.title.trim(), 'عنوان تعرفه معتبر نیست.');
  const snapshot = {
    tariff: id(tariff._id), tariffTitle: tariff.title, annualFixedAmount, annualRate,
    owner, ownershipId, start, end, days, area, calculationMethod, roundingUnit,
    periodFactor: fraction(n, d),
  };
  return ['charge-fixed', 'charge-variable'].map(serviceCode => {
    const fixed = serviceCode === 'charge-fixed';
    const service = services.find(s => s.code === serviceCode);
    check(service?.isActive && service.sourceType === 'Contract' && service.title && service.unit &&
      service.vatExempt === true && service.hasLevies === false, 'خدمت شارژ یا وضعیت مالیاتی آن معتبر نیست.');
    // Keep the prorated unit rate at decimal precision.
    // Round only the final line amount using roundingUnit.
    // Rounding the unit rate prematurely causes billing discrepancies.
    // Ensure compatibility with Moadian invoice validation.
    const rateN = BigInt(fixed ? annualFixedAmount : annualRate) * n;
    const raw = rateN * (fixed ? 100n : context.areaUnits);
    const unit = BigInt(roundingUnit);
    const divisor = d * 100n * unit;
    const amount = money(Number(((raw + divisor / 2n) / divisor) * unit));
    return {
      service: id(service._id), serviceCode, serviceTitle: service.title, unit: service.unit,
      sourceId: contractId, sourceType: 'Contract', contracts: [contractId],
      quantity: fixed ? 1 : area, rate: Number(rateN) / Number(d),
      amount, discount: 0, net: amount, tax: 0, levies: 0, total: amount,
      charge: { ...snapshot, effectiveUnitRate: fraction(rateN, d), vatExempt: true, hasLevies: false },
    };
  });
}

function totals(rows) {
  return rows.reduce((sum, row) => ({
    amount: money(sum.amount + row.amount), discount: money(sum.discount + row.discount),
    total: money(sum.total + row.total),
  }), { amount: 0, discount: 0, total: 0 });
}

// Discounts must correspond to this exact preview, one integer per line.
export function applyChargeDiscounts(candidate, discounts) {
  check(Array.isArray(discounts) && discounts.length === candidate.lines.length, 'تعداد تخفیف‌ها معتبر نیست.');
  const lines = candidate.lines.map((line, i) => {
    const discount = money(discounts[i]);
    check(discount <= line.amount, 'تخفیف از مبلغ ردیف بیشتر است.');
    const net = line.amount - discount;
    return { ...line, discount, net, total: net };
  });
  const sum = totals(lines);
  check(sum.total > 0, 'تخفیف کامل قبض مجاز نیست.');
  return { ...candidate, lines, ...sum };
}

// Walk the intersection in order, requiring exactly one source for every day.
function partition(range, rows, label) {
  const parts = [];
  let cursor = range.start;
  for (const row of rows.sort((a, b) => a.start.localeCompare(b.start))) {
    const start = max(range.start, row.start);
    const end = min(range.end, row.end);
    if (start >= end) continue;
    check(start === cursor, (start < cursor ? 'هم‌پوشانی ' : 'شکاف ') + label);
    parts.push({ start, end, source: row.source });
    cursor = end;
  }
  check(cursor === range.end, 'شکاف ' + label);
  return parts;
}

function subtract(range, coverage) {
  const free = [];
  let cursor = range.start;
  for (const { start, end } of coverage.sort((a, b) => a.start.localeCompare(b.start))) {
    if (end <= cursor || start >= range.end) continue;
    if (cursor < start) free.push({ start: cursor, end: start });
    cursor = max(cursor, end);
  }
  if (cursor < range.end) free.push({ start: cursor, end: range.end });
  return free;
}

function price(range, context, tariffs) {
  const rows = tariffs.filter(t => !t.deletedAt).map(source => {
    const start = date(source.effectiveFrom), end = next(date(source.effectiveTo));
    check(start < end, 'بازه تعرفه معکوس است.');
    return { start, end, source };
  });
  const lines = [];
  for (const part of partition(range, rows, 'تعرفه')) {
    let start = part.start;
    while (start < part.end) {
      const end = min(part.end, nextYear(start.slice(0, 4)));
      lines.push(...segmentLines(context, part.source, start, end));
      start = end;
    }
  }
  return { ...range, lines, ...totals(lines) };
}

// One contract per call. Request, contract and tariff ends are inclusive.
// Ownership and resolved bill coverage already use exclusive ends.
export function chargeCost({ contract, periodStart, periodEnd, tariffs, services,
  coverage = [], calculationMethod = 'monthly', roundingUnit = 1 }) {
  const contractId = id(contract._id);
  check([services, tariffs, coverage].every(Array.isArray), 'فهرست خدمات، تعرفه یا پوشش معتبر نیست.');
  const start = date(periodStart), end = next(date(periodEnd));
  check(start < end, 'بازه درخواست معکوس است.');
  check(contract.contractStartDate, 'تاریخ شروع قرارداد مشخص نیست.');
  const first = date(contract.contractStartDate);
  const last = contract.contractEndDate ? next(date(contract.contractEndDate)) : null;
  check(!last || first < last, 'بازه قرارداد معکوس است.');
  check(['monthly', 'daily'].includes(calculationMethod) && Number.isSafeInteger(roundingUnit) &&
    /^10*$/.test(String(roundingUnit)), 'تنظیمات شارژ معتبر نیست.');
  const context = { contractId, area: contract.area, areaUnits: areaUnits(contract.area),
    calculationMethod, roundingUnit, services };
  const eligible = { start: max(start, first), end: last ? min(end, last) : end };
  const result = { contractId, candidates: [], errors: [], warnings: [], free: [],
    requiresConfirmation: false, totals: totals([]) };
  if (eligible.start >= eligible.end) return { ...result, reason: 'خارج از بازه قرارداد' };
  const covered = coverage.filter(row => active.includes(row.status) && id(row.contractId) === contractId)
    .map(row => {
      const start = date(row.start), end = date(row.end);
      check(start < end, 'بازه پوشش قبلی معتبر نیست.');
      return { start, end, method: row.calculationMethod };
    });
  result.free = subtract(eligible, covered);
  if (!result.free.length) return { ...result, reason: 'تمام بازه قبلاً صادر شده است.' };
  if (covered.some(row => row.start < eligible.end && row.end > eligible.start)) {
    result.requiresConfirmation = true;
    result.warnings.push('بخشی از بازه قبلاً صادر شده است. بازه‌های آزاد را تأیید کنید.');
  }
  for (const range of result.free) {
    let owners;
    try {
      owners = partition(range, (contract.ownershipHistory ?? []).map(source => {
        const start = date(source.startDate), end = source.endDate == null ? range.end : date(source.endDate);
        check(source.endDate == null || start < end, 'بازه مالکیت معکوس است.');
        return { start, end, source };
      }), 'مالکیت');
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      result.errors.push({ ...range, message: error.message });
      continue;
    }
    for (const { start, end, source } of owners) {
      try {
        const owner = id(source.owner), ownershipId = id(source._id);
        const candidate = price({ start, end, contractor: owner, contractId },
          { ...context, owner, ownershipId }, tariffs);
        if (!candidate.amount) {
          result.warnings.push('مبلغ پس از گرد کردن صفر است. قبض صادر نمی‌شود: ' + start);
          continue;
        }
        result.candidates.push(candidate);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        result.errors.push({ start, end, message: error.message });
      }
    }
  }
  const years = new Set(result.candidates.flatMap(c => c.lines.map(l => l.charge.start.slice(0, 4))));
  if (covered.some(row => row.method && row.method !== calculationMethod &&
      [...years].some(year => row.start < nextYear(year) && row.end > year + '-01-01'))) {
    result.warnings.push('تغییر روش محاسبه در همان سال ممکن است نسبت شارژ را تغییر دهد.');
    result.requiresConfirmation = true;
  }
  result.totals = totals(result.candidates);
  return result;
}
