import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import { legacyServerInfo, verifiedLegacyToken } from './legacyConnection.js';
import { buildLegacyRequest, normalizeV1 } from './legacyPacket.js';
import { makeTaxId } from './taxId.js';

const base = 'https://tp.tax.gov.ir/req/api/self-tsp/';
const uuid = v => typeof v==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
// UID is ours (UUID). The server's tracking number is an opaque identifier.
function tracking(value) {
  if (Number.isSafeInteger(value) && value>0) return String(value);
  if (typeof value!=='string') return null;
  const text = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(text) ? text : null;
}
function sameId(a,b) {
  if (typeof a!=='string' || typeof b!=='string') return false;
  const compact = s=>s.trim().replaceAll('-','').toLowerCase();
  return (uuid(a.trim()) || /^[0-9a-f]{32}$/i.test(a.trim())) && compact(a)===compact(b);
}
const unknown = errorCode=>({status:'unknown',errorCode});
const safeCode = v=>typeof v==='string' && /^[A-Za-z0-9_.-]{1,48}$/.test(v) ? v : 'FAILED';

async function post(request,path,{headers,body}) {
  const response = await request(base+path,{method:'POST',headers,body:JSON.stringify(body),
    redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw Error('Unconfirmed');
  const reply = await response.json();
  if (reply?.errors?.length || !reply?.result) throw Error('Unconfirmed');
  return reply.result;
}

export function eligible(draft,config,input) {
  const a = draft?.allocation, h = a?.invoice?.header;
  if (!draft?._id || draft.status!=='draft' || draft.sentViaSepidar || !h ||
      config.companyNationalId!==draft.companyId || a.memory!==config.clientId ||
      !config.economicCode || h.tins!==config.economicCode || h.tbill!==draft.total ||
      h.inty!==1 || h.inp!==1 || h.ins!==1 || h.taxid!==a.taxid ||
      input?.confirm!==true || input.taxid!==a.taxid) return false;
  const expected = makeTaxId(a.memory,h.indatim,a.serial);
  return h.taxid===expected.taxid && h.inno===expected.inno;
}

export async function submitLegacy(draft,config,input,ledger,request=fetch) {
  if (!eligible(draft,config,input)) throw Error('Invalid approval');
  const token = await verifiedLegacyToken(config,request);
  const info = await legacyServerInfo(request);
  const envelope = buildLegacyRequest(draft.allocation.invoice,config,info,token);
  const uid = envelope.body.packets[0].uid;
  // Persist the signed packet UID before the only enqueue call. Never retry a lost response.
  const {row,fresh} = await ledger.claim({invoice:draft._id,companyId:draft.companyId,
    uid,memory:config.clientId,startedAt:Date.now(),status:'unknown',revision:0});
  if (!fresh) return row;
  let patch = unknown('RECEIPT_MISMATCH');
  try {
    const list = await post(request,'async/normal-enqueue',envelope);
    const item = Array.isArray(list) && list.length===1 && list[0];
    if (sameId(item?.uid,uid)) {
      if (tracking(item.referenceNumber) && !item.errorCode && !item.errorDetail)
        patch = {status:'pending',reference:tracking(item.referenceNumber),errorCode:null};
      else if (item.errorCode) patch = unknown(safeCode(String(item.errorCode)));
      else patch = unknown('RECEIPT_REFERENCE_INVALID');
    }
  } catch { patch = unknown('SEND_UNCONFIRMED'); }
  return ledger.update(row,patch);
}

export function inquiryPatch(row,result) {
  const items = result?.packetType==='INQUIRY_RESULT' && result.data;
  if (!Array.isArray(items) || items.length!==1) return unknown('NO_UNIQUE_MATCH');
  const item = items[0];
  if (!sameId(item?.uid,row.uid)) return unknown('INQUIRY_UID_MISMATCH');
  const reference = tracking(item.referenceNumber);
  if (!reference) return unknown('INQUIRY_REFERENCE_INVALID');
  if (row.reference && row.reference!==reference && !(uuid(row.reference) && sameId(reference,row.reference)))
    return unknown('INQUIRY_REFERENCE_MISMATCH');
  if ((typeof item.fiscalId==='string' ? item.fiscalId.trim() : null)!==row.memory && !(item.fiscalId==null && item.status==='FAILED' && row.reference))
    return unknown('INQUIRY_MEMORY_MISMATCH');
  const data = item.data;
  if (item.status==='IN_PROGRESS') return {reference,status:'pending',errorCode:null};
  if (item.status==='SUCCESS' && (data?.taxResult==='SUCCESS' || data?.success===true) &&
      data.success!==false && (!data.taxResult || data.taxResult==='SUCCESS') &&
      !data.error?.length && item.packetType!=='ERROR')
    return {reference,status:'accepted',errorCode:null};
  if (item.status==='FAILED' && data?.success!==true && data?.taxResult!=='SUCCESS')
    return {reference,status:'rejected',errorCode:safeCode(String(data?.error?.[0]?.code ?? data?.taxResult ?? 'FAILED'))};
  return {...unknown('INVALID_RESULT'),reference};
}

export async function inquireLegacy(row,config,ledger,request=fetch) {
  if (!uuid(row.uid) || row.companyId!==config.companyNationalId || row.memory!==config.clientId)
    throw Error('Invalid scope');
  if (!['pending','unknown'].includes(row.status)) return row;
  const token = await verifiedLegacyToken(config,request);
  const requestTraceId = randomUUID(), timestamp = String(Date.now());
  const packet = {uid:null,packetType:'INQUIRY_BY_UID',retry:false,data:[{uid:row.uid,fiscalId:row.memory}],
    encryptionKeyId:'',symmetricKey:'',iv:'',fiscalId:'',dataSignature:''};
  const key = createPrivateKey({key:config.privateKey,passphrase:config.passphrase});
  // Sync v1 merges packet fields directly with the trace headers (as in GET_TOKEN).
  const message = normalizeV1({Authorization:token,...packet,requestTraceId,timestamp});
  const signature = sign('RSA-SHA256',Buffer.from(message),key).toString('base64');
  let patch;
  try {
    const result = await post(request,'sync/INQUIRY_BY_UID',{
      headers:{requestTraceId,timestamp,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:{time:1,packet,signature}});
    patch = inquiryPatch(row,result);
  } catch { patch = unknown('INQUIRY_UNCONFIRMED'); }
  return ledger.update(row,patch);
}
