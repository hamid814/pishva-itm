export function isSuperuser(user) {
  return user?.roles?.includes('superuser') && user.roleOptions?.some(r => r.code === 'superuser' && r.isActive);
}
