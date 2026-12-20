import moment from 'moment-jalaali';

export const alertThreshold = 50;
const periods = [
  ['averageDailyConsumption', 0, 'کل سابقه'],
  ['averageDailyConsumption6M', 6, '۶ ماهه'],
  ['averageDailyConsumption12M', 12, '۱۲ ماهه'],
];

// Treat readings as calendar days, independent of changes in the local UTC offset.
function day(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

// Input is chronological. Interpolate only the interval crossing a window boundary.
export function averages(rows, minReadings = 2) {
  const last = rows.at(-1);
  const results = {};
  for (const [key, months] of periods) {
    const start = months && last ? day(moment(last.readingDate).subtract(months, 'jMonth').toDate()) : -Infinity;
    let intervals = 0;
    let volume = 0;
    let days = 0;
    for (let i = rows.length - 1; i > 0; i--) {
      const end = day(rows[i].readingDate);
      if (end <= start) break;
      const from = day(rows[i - 1].readingDate);
      const difference = rows[i].value - rows[i - 1].value;
      // Only positive consumption contributes to the comparison baseline.
      if (difference <= 0 || end <= from) continue;
      const covered = end - Math.max(start, from);
      volume += difference * (covered / (end - from));
      days += covered;
      intervals++;
    }
    results[key] = intervals >= minReadings - 1 ? volume / days : null;
  }
  return results;
}

export function assessReading(previous, reading, { alertPercent = alertThreshold, minReadings = 2 } = {}) {
  const before = previous.at(-1);
  if (!before) return null;
  const days = day(reading.readingDate) - day(before.readingDate);
  if (days <= 0) return null;
  const consumption = reading.value - before.value;
  const daily = consumption / days;
  const baseline = averages(previous, minReadings);
  const alerts = [];
  for (const [key] of periods) {
    const mean = baseline[key];
    if (!(mean > 0)) continue;
    const deviation = (daily / mean - 1) * 100;
    if (Math.abs(deviation) + 1e-10 >= alertPercent) alerts.push({ key, deviation });
  }
  return { days, consumption, daily, baseline, threshold: alertPercent, alerts };
}

export function consumptionWarning(assessment) {
  if (!assessment) return null;
  if (assessment.consumption === 0) return 'مصرف صفر است. عدد کنتور و وضعیت فعالیت واحد را بررسی کنید.';
  if (!assessment.alerts.length) return null;
  return 'مصرف روزانه غیرعادی است. ' + assessment.alerts.map(({ key, deviation }) => {
    const label = periods.find(([field]) => field === key)[2];
    const percent = Math.abs(deviation).toLocaleString('fa-IR', { maximumFractionDigits: 1 });
    return percent + '٪ ' + (deviation > 0 ? 'بیشتر' : 'کمتر') + ' از میانگین ' + label;
  }).join('، ');
}
