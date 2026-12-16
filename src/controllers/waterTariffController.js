import WaterTariff from '../models/WaterTariff.js';
import { normalizeDigits } from '../utils/normalize.js';
import { waterCost } from '../utils/waterCost.js';

const bad = (res, message) => res.status(400).json({ message });
function number(value, percent = false) {
  if (!['number', 'string'].includes(typeof value)) return NaN;
  const text = normalizeDigits(value).trim().replace('٫', '.');
  return (percent ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(text) ? Number(text) : NaN;
}

export async function listTariffs(req, res) {
  const tariffs = await WaterTariff.find().sort({ effectiveFrom: -1 }).populate('createdBy', 'name').lean();
  res.json({ tariffs });
}

export async function createTariff(req, res) {
  const input = req.body ?? {};
  const { title, effectiveFrom, description } = input;
  if (typeof title !== 'string' || typeof effectiveFrom !== 'string' ||
      (description != null && typeof description !== 'string')) return bad(res, 'عنوان و تاریخ شروع الزامی است.');
  const fields = { title, effectiveFrom: normalizeDigits(effectiveFrom), description, createdBy: req.user._id,
    waterRate: number(input.waterRate), monthlyFixedFee: number(input.monthlyFixedFee), vatRate: number(input.vatRate, true) };
  for (const key of ['excessWaterRate', 'sewageRate', 'excessSewageRate']) {
    if (input[key] != null && input[key] !== '') fields[key] = number(input[key]);
  }
  try {
    const tariff = await WaterTariff.create(fields);
    return res.status(201).json({ tariff });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'برای این تاریخ تعرفه ثبت شده است.' });
    if (error.name === 'ValidationError') return bad(res, 'عنوان، تاریخ، نرخ‌های صحیح نامنفی و درصد مالیات را بررسی کنید.');
    throw error;
  }
}

export async function previewTariff(req, res) {
  const { from, to, volume } = req.body ?? {};
  if (typeof from !== 'string' || typeof to !== 'string') return bad(res, 'تاریخ‌ها را وارد کنید.');
  const tariffs = await WaterTariff.find().sort({ effectiveFrom: 1 }).lean();
  try {
    return res.json(waterCost(normalizeDigits(from), normalizeDigits(to), number(volume), tariffs));
  } catch (error) {
    if (error instanceof RangeError) return bad(res, error.message);
    throw error;
  }
}
