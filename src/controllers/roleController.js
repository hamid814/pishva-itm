import Role from '../models/Role.js';
import User from '../models/User.js';
import { defaultRoles, permissions, hasPermission } from '../rbac.js';

export async function listRoles(req, res) {
  const counts = await User.aggregate([
    { $project: { keys: { $cond: [
      { $eq: [{ $type: '$roles' }, 'missing'] }, ['$role'], '$roles',
    ] } } },
    { $unwind: '$keys' },
    { $group: { _id: '$keys', count: { $sum: 1 } } },
  ]);
  const byKey = new Map(counts.map(({ _id, count }) => [
    typeof _id === 'string' ? 'code:' + _id : String(_id), count,
  ]));
  const roles = req.roleCatalog.map(role => ({
    ...role,
    count: (byKey.get(String(role._id)) ?? 0) + (byKey.get('code:' + role.code) ?? 0),
  }));
  res.json({ roles, permissions: Object.values(permissions) });
}

export async function saveRole(req, res) {
  const { name, code, permissions: grants, isActive, updatedAt } = req.body ?? {};
  const current = req.roleCatalog.find(r => String(r._id) === req.params.id);
  if (req.params.id && !current) return res.status(404).json({ message: 'نقش پیدا نشد.' });
  if (current?.code === 'superuser' || (!current && defaultRoles.some(r => r.code === code))) {
    return res.status(403).json({ message: 'این کد سیستمی محافظت شده است.' });
  }
  if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
      typeof code !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(code) ||
      (current && current.code !== code) || typeof isActive !== 'boolean' ||
      !Array.isArray(grants) || new Set(grants).size !== grants.length ||
      grants.some(p => !Object.values(permissions).includes(p))) {
    return res.status(400).json({ message: 'نام، کد یا مجوزهای نقش معتبر نیست.' });
  }
  if (grants.includes(permissions.deleteSubscriptions)) {
    return res.status(403).json({ message: 'حذف انشعاب فقط برای سوپریوزر مجاز است.' });
  }
  if ([...grants, ...(current?.permissions ?? [])].some(p => !hasPermission(req.actorRoles, p))) {
    return res.status(403).json({ message: 'فقط مجوزهای خودتان را می‌توانید مدیریت کنید.' });
  }
  const data = { name: name.trim(), permissions: grants, isActive, companyAccountsConfigured: true };
  try {
    if (!current) return res.status(201).json({ role: await Role.create({ ...data, code }) });
    const role = updatedAt === current.updatedAt?.toISOString() && await Role.findOneAndUpdate(
      { _id: current._id, updatedAt: current.updatedAt },
      { $set: data }, { new: true, runValidators: true },
    );
    if (!role) return res.status(409).json({ message: 'نقش تغییر کرده است. صفحه را تازه کنید.' });
    return res.json({ role });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'کد نقش تکراری است.' });
    throw error;
  }
}
