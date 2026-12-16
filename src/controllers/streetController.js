import mongoose from 'mongoose';
import Street from '../models/Street.js';
import { hasPermission, permissions } from '../rbac.js';

export function streetAccess(req, res, next) {
  const manager = req.actorRoles.some(role => role.isActive && role.code === 'superuser');
  const canList = req.method === 'GET' && [permissions.readUsers, permissions.readSubscriptions]
    .some(permission => hasPermission(req.actorRoles, permission));
  if (manager || canList) {
    return next();
  }
  return res.status(403).json({ message: 'اجازه دسترسی به خیابان‌ها را ندارید.' });
}

export async function listStreets(req, res) {
  const streets = await Street.find().select('name readingOrder').sort({ readingOrder: 1, name: 1 }).lean();
  res.json({ streets });
}

export async function saveStreet(req, res) {
  const { id } = req.params;
  if (id && !mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: 'شناسه خیابان معتبر نیست.' });
  }
  const { name, readingOrder } = req.body ?? {};
  const street = id ? await Street.findById(id) : new Street();
  if (!street) return res.status(404).json({ message: 'خیابان پیدا نشد.' });
  street.set({ name, readingOrder });
  try {
    await street.save();
    return res.status(id ? 200 : 201).json({ street });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'این خیابان قبلاً ثبت شده است.' });
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: 'نام خیابان و ترتیب بازدید (عدد صحیح مثبت) را وارد کنید.' });
    }
    throw error;
  }
}
