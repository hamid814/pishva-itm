import { createMoadianReader } from './reader.js';

// Read-only. A successful check never authorizes switching issuers or sending invoices.
export async function checkMoadianConnection(config, request) {
  const fail = reason => ({ verified: false, reason });
  if (!config?.certificate) return fail('CERTIFICATE_REQUIRED');
  if (!config.privateKey) return fail('PRIVATE_KEY_REQUIRED');
  if (!/^\d{11}$/.test(config.companyNationalId ?? '') ||
      typeof config.companyNationalId !== 'string') return fail('COMPANY_ID_REQUIRED');
  let reader;
  try {
    reader = createMoadianReader(config, request);
  } catch {
    return fail('INVALID_CREDENTIALS_OR_MEMORY_ID');
  }
  try {
    await reader.serverInformation();
  } catch {
    return fail('SERVER_CHECK_FAILED');
  }
  try {
    const info = await reader.fiscalInformation();
    if (info.nationalId !== config.companyNationalId) return fail('OWNER_MISMATCH');
    if (info.fiscalStatus !== 'ACTIVE') return fail('MEMORY_NOT_ACTIVE');
    return { verified: true };
  } catch {
    return fail('MEMORY_CHECK_FAILED');
  }
}
