import { randomUUID } from 'node:crypto';

// RC_TICS.IS v1.5 pp. 32–38. Claim once before contacting the transport.
const uuid = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const unknown = errorCode => ({ status: 'unknown', errorCode });
const final = s => s.status === 'accepted' || s.status === 'rejected';

export function deliveryEngine(client, ledger) {
  async function submit(draft, payload) {
    if (!draft?._id || !draft.companyId || draft.sentViaSepidar || draft.memory !== client.memory ||
        typeof payload !== 'string' || !/^[\w-]+(?:\.[\w-]+){4}$/.test(payload))
      throw Error('Invalid invoice or prior submission');
    const claim = await ledger.claim({
      invoice: draft._id, companyId: draft.companyId, memory: client.memory,
      uid: randomUUID(), startedAt: Date.now(), status: 'unknown', revision: 0,
    });
    if (!claim.fresh) return claim.row;
    const row = claim.row;
    let patch;
    try {
      const response = await client.send({ header: { requestTraceId: row.uid, fiscalId: row.memory }, payload });
      const receipt = response?.result?.[0];
      patch = Array.isArray(response?.result) && response.result.length === 1 &&
        receipt?.uid === row.uid && uuid(receipt.referenceNumber)
        ? { status: 'pending', reference: receipt.referenceNumber, errorCode: null }
        : unknown('RECEIPT_MISMATCH');
    } catch { patch = unknown('SEND_UNCONFIRMED'); }
    return ledger.update(row, patch);
  }

  async function inquire(row) {
    if (row.memory !== client.memory || !uuid(row.uid)) throw Error('Invalid inquiry');
    if (final(row)) return row;
    let matches;
    try {
      const list = await client.inquire(row);
      matches = list.filter(item => item?.uid === row.uid && item.fiscalId === row.memory &&
        uuid(item.referenceNumber) && (!row.reference || item.referenceNumber === row.reference));
    } catch { return ledger.update(row, unknown('INQUIRY_UNCONFIRMED')); }
    if (matches.length !== 1) return ledger.update(row, unknown('NO_UNIQUE_MATCH'));
    const [item] = matches;
    let patch = unknown(['TIMEOUT','NOT_FOUND'].includes(item.status) ? item.status : 'INVALID_RESULT');
    if (item.status === 'IN_PROGRESS') patch = { status: 'pending', errorCode: null };
    if (item.status === 'SUCCESS' && item.data?.success === true && !item.data.error?.length)
      patch = { status: 'accepted', errorCode: null };
    if (item.status === 'FAILED' && item.data?.success === false) {
      const code = String(item.data.error?.[0]?.code ?? '');
      patch = { status: 'rejected', errorCode: /^[\w-]{1,48}$/.test(code) ? code : 'FAILED' };
    }
    return ledger.update(row, { ...patch, reference: item.referenceNumber });
  }
  return { submit, inquire };
}

// This ledger is deliberately scoped to one isolated preview.
export function simulationLedger() {
  let current;
  return {
    async claim(row) {
      if (current) {
        if (String(current.invoice) !== String(row.invoice) || current.companyId !== row.companyId ||
            current.memory !== row.memory) throw Error('Simulation scope changed');
        return { fresh: false, row: current };
      }
      current = row;
      return { fresh: true, row };
    },
    async update(row, patch) {
      if (current.uid === row.uid && current.revision === row.revision && !final(current))
        current = { ...current, ...patch, revision: row.revision + 1 };
      return current;
    },
  };
}

// For the future issuer only. The invoice ID is the submission _id so Mongo's
// built-in unique index arbitrates simultaneous workers, including after restart.
// A crash before receiving the reply leaves a durable UID to inquire by.
export function submissionLedger(Submission, actor) {
  const snapshot = doc => {
    const { invoice, companyId, uid, memory, startedAt, revision, status, reference, errorCode } = doc;
    return { invoice, companyId, uid, memory, startedAt, revision, status, reference, errorCode };
  };
  async function existing(row) {
    const saved = await Submission.findOne({ _id:row.invoice, invoice:row.invoice,
      companyId:row.companyId, memory:row.memory }).lean();
    if (!saved) throw Error('Submission scope conflict');
    return snapshot(saved);
  }
  return {
    async claim(row) {
      try {
        const [created] = await Submission.create([{ ...row, _id:row.invoice, actor,
          events:[{ at:new Date(), status:'unknown' }] }], { writeConcern:{w:'majority'} });
        return { fresh:true, row:snapshot(created) };
      } catch (e) {
        if (e.code !== 11000) throw e;
        return { fresh:false, row:await existing(row) };
      }
    },
    async update(row, patch) {
      const updated = await Submission.findOneAndUpdate({
        _id:row.invoice, companyId:row.companyId, uid:row.uid, memory:row.memory,
        revision:row.revision, status:{ $in:['unknown','pending'] },
      }, {
        $set:patch, $inc:{revision:1}, $push:{events:{ $each:[{...patch,at:new Date()}], $slice:-100 }},
      }, {new:true, runValidators:true, writeConcern:{w:'majority'}}).lean();
      return updated ? snapshot(updated) : existing(row);
    },
  };
}
