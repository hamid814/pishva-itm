import Role from '../models/Role.js';
import { defaultRoles, hasPermission, permissions, waterAndBillPermissions } from '../rbac.js';

export async function addWaterPermissions() {
  const allowed = new Set(Object.values(waterAndBillPermissions));
  await Role.updateMany({ code: { $ne: 'superuser' }, permissions: permissions.deleteSubscriptions },
    { $pull: { permissions: permissions.deleteSubscriptions } });
  for (const role of defaultRoles) {
    const grants = role.permissions.filter(permission => allowed.has(permission));
    if (!grants.length) continue;
    await Role.updateOne(
      { code: role.code, permissions: { $not: { $all: grants } } },
      { $addToSet: { permissions: { $each: grants } } },
      { runValidators: true },
    );
  }
}

const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' });

export function canEditReading(actorRoles, actorId, reading, { hasActiveBill, now = new Date() } = {}) {
  if (hasActiveBill !== false) return false;
  if (hasPermission(actorRoles, permissions.updateReadings)) return true;
  if (!hasPermission(actorRoles, permissions.updateOwnReadings) || !actorId ||
      String(actorId) !== String(reading.createdBy) || !reading.createdAt) return false;
  const created = new Date(reading.createdAt);
  return created <= now && localDay.format(created) === localDay.format(now);
}
