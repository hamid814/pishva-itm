import { randomUUID } from 'node:crypto';
import { deliveryEngine, simulationLedger } from './delivery.js';
import { createDeliveryClient } from './reader.js';

// No outbound traffic or database writes. All replies originate in this function.
export async function simulateDelivery(credentials, payload, scenario) {
  if (!['success','reject','lost','pending'].includes(scenario)) throw Error('Unsupported scenario');
  const fiscalId = credentials.clientId;
  const referenceNumber = randomUUID();
  let uid, nonce;
  const transport = async (target, options) => {
    const { pathname, searchParams } = new URL(target);
    if (pathname.endsWith('/nonce')) {
      nonce = randomUUID();
      return Response.json({ nonce });
    }
    const token = options.headers.Authorization.split('.')[1];
    const claims = JSON.parse(Buffer.from(token, 'base64url'));
    if (!nonce || claims.nonce !== nonce || claims.clientId !== fiscalId) throw Error('Invalid challenge');
    nonce = null;
    if (pathname.endsWith('/invoice') && options.method === 'POST') {
      const [packet] = JSON.parse(options.body);
      if (uid || packet.header.fiscalId !== fiscalId || packet.payload !== payload) throw Error('Invalid packet');
      uid = packet.header.requestTraceId;
      if (scenario === 'lost') throw Error('Simulated lost receipt');
      return Response.json({ timestamp: Date.now(), result: [{ uid, referenceNumber }] });
    }
    const matched = scenario === 'lost'
      ? pathname.endsWith('/inquiry-by-uid') && searchParams.get('uidList') === uid && searchParams.get('fiscalId') === fiscalId
      : pathname.endsWith('/inquiry-by-reference-id') && searchParams.get('referenceIds') === referenceNumber;
    if (!matched || options.method !== 'GET') throw Error('Invalid inquiry');
    const status = scenario === 'pending' ? 'IN_PROGRESS' : scenario === 'reject' ? 'FAILED' : 'SUCCESS';
    return Response.json([{ uid, fiscalId, referenceNumber, status,
      data: { success: status === 'SUCCESS', error: status === 'FAILED' ? [{code:'012802'}] : [] } }]);
  };
  const engine = deliveryEngine(createDeliveryClient(credentials, transport), simulationLedger());
  const receipt = await engine.submit({ _id: 'local', companyId: 'local', memory: fiscalId }, payload);
  const result = await engine.inquire(receipt);
  return { localOnly: true, receipt: receipt.status, lookup: receipt.reference ? 'reference' : 'uid',
    status: result.status, errorCode: result.errorCode };
}
