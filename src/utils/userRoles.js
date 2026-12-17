import { hasPermission, permissions } from '../rbac.js';

// Only documents created before roles existed can use the legacy code.
export function assignedRoles(user, catalog) {
  if (user.roles === undefined) return catalog.filter(r => r.code === user.role);
  const ids = new Set((user.roles ?? []).map(String));
  return catalog.filter(r => ids.has(String(r._id)));
}

export function requestedRoles(body, catalog) {
  const codes = body.roles === undefined ? [body.role] : body.roles;
  if (!Array.isArray(codes) || !codes.length ||
      (body.roles !== undefined && body.role !== undefined)) return null;
  const roles = catalog.filter(r => r.isActive && codes.includes(r.code));
  if (roles.length !== codes.length) return null;
  const role = codes.includes('contractor') ? 'contractor' : codes[0];
  return { role, roles: roles.map(r => r._id) };
}

export function canManage(actor, target, catalog, action) {
  const create = action === 'create';
  const roles = assignedRoles(target, catalog);
  if (!roles.length || (target.roles !== undefined && roles.length !== target.roles?.length)) {
    return false;
  }
  // An operator may not delegate permissions they do not hold.
  if (roles.some(r => r.code === 'superuser') &&
      !actor.some(r => r.isActive && r.code === 'superuser')) return false;
  if (roles.some(r => r.permissions.some(p => !hasPermission(actor, p)))) return false;
  if (hasPermission(actor, create ? permissions.createUsers : permissions.updateUsers)) {
    return true;
  }
  return roles.length === 1 && roles[0].code === 'contractor' &&
    hasPermission(actor, create ? permissions.createContractors : permissions.updateContractors);
}

export function roleCodes(user, catalog) {
  return assignedRoles(user, catalog).map(r => r.code);
}
