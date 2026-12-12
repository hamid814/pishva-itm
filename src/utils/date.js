import moment from 'moment-jalaali';

// Parse Jalali date strictly
export const parseJalaliDate = (date) => {
  return moment(date, 'jYYYY-jMM-jDD', true);
};

// Validate Jalali date
export const isValidJalaliDate = (date) => {
  return parseJalaliDate(date).isValid();
};

// Format JavaScript Date to Jalali string
export const formatJalaliDate = (date = new Date()) => {
  return moment(date).format('jYYYY-jMM-jDD');
};

// Get current Jalali date
export const getTodayJalali = () => {
  return moment().format('jYYYY-jMM-jDD');
};

// Compare two Jalali dates
export const compareJalaliDates = (date1, date2) => {
  const first = parseJalaliDate(date1);
  const second = parseJalaliDate(date2);

  if (!first.isValid() || !second.isValid()) {
    throw new Error('Invalid Jalali date');
  }

  if (first.isBefore(second, 'day')) return -1;
  if (first.isAfter(second, 'day')) return 1;

  return 0;
};

// Add or subtract time
export const addJalaliDate = (date, amount, unit = 'day') => {
  const parsedDate = parseJalaliDate(date);

  if (!parsedDate.isValid()) {
    throw new Error('Invalid Jalali date');
  }

  return parsedDate.add(amount, unit).format('jYYYY-jMM-jDD');
};
