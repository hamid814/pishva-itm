const normalizeDigits = (value) =>
  String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\s-]/g, '');

export const normalizeNationalId = (value) => normalizeDigits(value);

// کد ملی اشخاص حقیقی
export const isValidNaturalId = (value) => {
  const id = normalizeNationalId(value);

  if (!/^\d{10}$/.test(id)) return false;
  if (/^(\d)\1{9}$/.test(id)) return false;

  const checkDigit = Number(id[9]);

  const sum = [...id.slice(0, 9)].reduce(
    (total, digit, index) => total + Number(digit) * (10 - index),
    0,
  );

  const remainder = sum % 11;

  return remainder < 2
    ? checkDigit === remainder
    : checkDigit === 11 - remainder;
};

// شناسه ملی اشخاص حقوقی
export const isValidLegalId = (value) => {
  const id = normalizeNationalId(value);

  if (!/^\d{11}$/.test(id)) return false;
  if (/^(\d)\1{10}$/.test(id)) return false;

  // ارقام چهارم تا نهم نباید همگی صفر باشند
  if (id.slice(3, 9) === '000000') return false;

  const digits = [...id].map(Number);
  const d = digits[9] + 2;

  const weights = [29, 27, 23, 19, 17];

  const sum = digits
    .slice(0, 10)
    .reduce(
      (total, digit, index) => total + (digit + d) * weights[index % 5],
      0,
    );

  const remainder = sum % 11;
  const checkDigit = remainder === 10 ? 0 : remainder;

  return digits[10] === checkDigit;
};
