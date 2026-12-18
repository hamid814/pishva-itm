import BankAccount from '../models/BankAccount.js';
import { isId } from '../utils/subscriptionFields.js';

export async function listCompanyAccounts(req, res) {
  const accounts = await BankAccount.find({ isActive: true })
    .select('title bank accountNumber cardNumber iban').sort({ bank: 1, title: 1 }).lean();
  res.set('Cache-Control', 'no-store').json({ accounts });
}

export async function listAccounts(req, res) {
  const accounts = await BankAccount.find().sort({ isActive: -1, bank: 1, title: 1 }).lean();
  res.set('Cache-Control', 'no-store').json({ accounts });
}

export async function saveAccount(req, res) {
  const { id } = req.params;
  const input = req.body ?? {};
  const fields = ['title', 'bank', 'accountNumber'];
  if (fields.some(k => typeof input[k] !== 'string' || !input[k].trim()) ||
      (input.iban !== undefined && typeof input.iban !== 'string') ||
      (input.cardNumber !== undefined && typeof input.cardNumber !== 'string') ||
      typeof input.isActive !== 'boolean' || (id && (!isId(id) || !Number.isSafeInteger(input.__v)))) {
    return res.status(400).json({ message: 'عنوان، نام بانک، شماره حساب و وضعیت را بررسی کنید.' });
  }
  const conflict = () => res.status(409).json({ message: 'حساب تغییر کرده است. فهرست را به‌روز کنید.' });
  const account = id ? await BankAccount.findById(id) : new BankAccount({ createdBy: req.user._id });
  if (!account) return res.status(404).json({ message: 'حساب پیدا نشد.' });
  if (id && account.__v !== input.__v) return conflict();
  for (const key of fields) account[key] = input[key];
  account.iban = input.iban;
  if (input.cardNumber !== undefined) account.cardNumber = input.cardNumber;
  account.isActive = input.isActive;
  account.updatedBy = req.user._id;
  try {
    await account.save();
    res.status(id ? 200 : 201).json({ id: account.id });
  } catch (error) {
    if (error.name === 'VersionError') return conflict();
    if (error.code === 11000) return res.status(409).json({ message: 'شماره حساب این بانک یا شبا قبلاً ثبت شده است.' });
    if (error.name === 'ValidationError') return res.status(400).json({
      message: error.errors.cardNumber ? 'شماره کارت باید ۱۶ رقم باشد.' :
        error.errors.iban ? 'شماره شبای ایرانی معتبر وارد کنید.' : 'مشخصات و شماره حساب را بررسی کنید.',
    });
    throw error;
  }
}
