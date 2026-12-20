// RC_DCPS.SN: six-character memory ID, Unix day, serial, Verhoeff check digit.
export const MAX_SERIAL = 999999999999;
const permutations = [
  '0123456789','1576283094','5803796142','8916043527',
  '9453126870','4286573901','2793806415','7046913258',
];
const hex = (n, width) => n.toString(16).toUpperCase().padStart(width, '0');

function checkDigit(digits) {
  let state = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(permutations[(i + 1) % 8][digits[digits.length - i - 1]]);
    // Dihedral group D5: rotations 0..4 and reflections 5..9.
    const flip = state >= 5;
    const rotation = (state + (flip ? -digit : digit) + 10) % 5;
    state = rotation + (flip !== (digit >= 5) ? 5 : 0);
  }
  return '0432156789'[state];
}

export function makeTaxId(memoryId, issuedAtMs, serial) {
  if (typeof memoryId !== 'string' || !/^[1-9ADEFGHKMNOPRTWXYZ]{6}$/.test(memoryId) ||
      /^(P|N|TP)/.test(memoryId)) throw RangeError('شناسه حافظه ارسال مستقیم معتبر نیست.');
  const day = Math.floor(issuedAtMs / 86400000);
  if (!Number.isSafeInteger(issuedAtMs) || day < 0 || day > 999999)
    throw RangeError('زمان صدور معتبر نیست.');
  if (!Number.isSafeInteger(serial) || serial < 1 || serial > MAX_SERIAL)
    throw RangeError('سریال باید عدد صحیح مثبت حداکثر ۱۲ رقمی باشد.');
  const digits = memoryId.replace(/[A-Z]/g, c => String(c.charCodeAt(0))) +
    String(day).padStart(6, '0') + String(serial).padStart(12, '0');
  const inno = hex(serial, 10);
  return { taxid: memoryId + hex(day, 5) + inno + checkDigit(digits), inno, indatim: issuedAtMs };
}

export function parseLastSerial(text) {
  if (typeof text !== 'string' || !/^\d{1,12}$/.test(text))
    throw RangeError('آخرین سریال را در مبنای ده وارد کنید.');
  return Number(text);
}
