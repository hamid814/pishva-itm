export function canCreateContract(permissions = []) {
  return permissions.includes('users.read') &&
    (permissions.includes('users.create') || permissions.includes('contractors.create')) &&
    (permissions.includes('users.update') || permissions.includes('contractors.update'));
}
