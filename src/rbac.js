// Only operations currently supported by the users API.
export const permissions = Object.freeze({
  readUsers: 'users.read',
  createUsers: 'users.create',
  updateUsers: 'users.update',
  createContractors: 'contractors.create',
  updateContractors: 'contractors.update',
});

export const defaultRoles = [
  {
    code: 'superuser',
    name: 'سوپریوزر',
    permissions: Object.values(permissions),
  },
  {
    code: 'admin',
    name: 'مدیر سیستم',
    permissions: [
      permissions.readUsers,
      permissions.createContractors,
      permissions.updateContractors,
    ],
  },
  { code: 'contractor', name: 'پیمانکار', permissions: [] },
  { code: 'boardmember', name: 'عضو هیئت مدیره', permissions: [] },
  { code: 'security', name: 'حراست', permissions: [] },
  { code: 'employee', name: 'کارمند', permissions: [] },
  { code: 'accountant', name: 'حسابدار', permissions: [] },
];

// Expects populated role documents. Missing or disabled roles grant nothing.
export function hasPermission(roles, permission) {
  return (
    Object.values(permissions).includes(permission) &&
    Array.isArray(roles) &&
    roles.some(
      (role) =>
        role?.isActive === true &&
        Array.isArray(role.permissions) &&
        role.permissions.includes(permission),
    )
  );
}
