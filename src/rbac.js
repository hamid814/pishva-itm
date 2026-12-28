export const waterAndBillPermissions = Object.freeze({
  readSubscriptions: 'water.subscriptions.read',
  createSubscriptions: 'water.subscriptions.create',
  updateSubscriptions: 'water.subscriptions.update',
  deleteSubscriptions: 'water.subscriptions.delete',
  createWaterEvents: 'water.subscriptions.events.create',
  updateWaterConnection: 'water.subscriptions.connection.update',
  readReadings: 'water.readings.read',
  createReadings: 'water.readings.create',
  updateReadings: 'water.readings.update',
  updateOwnReadings: 'water.readings.updateOwn',
  estimateReadings: 'water.readings.estimate',
  readAnomalies: 'water.anomalies.read',
  reviewAnomalies: 'water.anomalies.review',
  readWaterTariffs: 'water.tariffs.read',
  manageWaterTariffs: 'water.tariffs.manage',
  manageWaterSettings: 'water.settings.manage',
  readBills: 'bills.read',
  createBills: 'bills.create',
  autoCreateBills: 'bills.autoCreate',
  cancelBills: 'bills.cancel',
});

export const permissions = Object.freeze({
  ...waterAndBillPermissions,
  createChargeBills: 'charge.billing.create',
  readChargeTariffs: 'charge.tariffs.read',
  manageChargeTariffs: 'charge.tariffs.manage',
  taxRead: 'tax.read', taxCreate: 'tax.create', taxUpdate: 'tax.update',
  taxProducts: 'tax.products', taxBatch: 'tax.batch',
  readCompanyAccounts: 'companyAccounts.read',
  readUsers: 'users.read',
  createUsers: 'users.create',
  updateUsers: 'users.update',
  createContractors: 'contractors.create',
  updateContractors: 'contractors.update',
  transferContracts: 'contracts.transfer',
  deleteContracts: 'contracts.delete',
});

const waterView = [permissions.readSubscriptions, permissions.readReadings];
const waterReports = [...waterView, permissions.readAnomalies, permissions.readWaterTariffs];
const billing = [permissions.readBills, permissions.createBills, permissions.autoCreateBills];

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
      ...waterReports,
      permissions.createSubscriptions,
      permissions.updateSubscriptions,
      permissions.createWaterEvents,
      permissions.updateWaterConnection,
      permissions.createReadings,
      permissions.updateReadings,
      permissions.estimateReadings,
      permissions.reviewAnomalies,
      ...billing,
      permissions.cancelBills,
    ],
  },
  { code: 'contractor', name: 'طرف قرارداد', permissions: [permissions.readCompanyAccounts] },
  { code: 'boardmember', name: 'عضو هیئت مدیره', permissions: [...waterReports] },
  { code: 'security', name: 'حراست', permissions: [] },
  { code: 'employee', name: 'کارمند', permissions: [] },
  { code: 'accountant', name: 'حسابدار', permissions: [...waterReports, ...billing] },
  {
    code: 'meterreader',
    name: 'مأمور قرائت کنتور',
    permissions: [
      ...waterView, permissions.createWaterEvents, permissions.createReadings, permissions.updateOwnReadings,
    ],
  },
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

export const canReadCompanyAccounts = req => hasPermission(req.actorRoles, permissions.readCompanyAccounts);
