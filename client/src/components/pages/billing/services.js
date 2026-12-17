import { lazy } from 'react';

export const serviceLabels = { water: 'مصرف آب', 'water-fee': 'آبونمان', charge: 'شارژ', sewage: 'فاضلاب', waste: 'زباله', asphalt: 'آسفالت' };

// Water fees are included in the water bill.
export const billForms = [
  {
    code: 'water',
    permissions: ['water.subscriptions.read'],
    Form: lazy(() => import('../water/WaterBillForm')),
  },
  { code: 'charge' },
  { code: 'sewage' },
  { code: 'waste' },
  { code: 'asphalt' },
];

export function availableBillForms(permissions = []) {
  if (!permissions.includes('bills.read') || !permissions.includes('bills.create')) return [];
  return billForms.filter(({ Form, permissions: required = [] }) =>
    Form && required.every(code => permissions.includes(code))
  );
}
