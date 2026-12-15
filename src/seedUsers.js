import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User.js';
import Contract from './models/Contract.js';
import { addContract, createAccount, contractData } from './utils/contracts.js';
import { randomBytes } from 'node:crypto';
import { seedNationalId } from './utils/seedNationalId.js';
import { isValidJalaliDate } from './utils/date.js';

dotenv.config({ path: './config/config.env' });

const makePassword = () => process.env.SEED_USER_PASSWORD || randomBytes(18).toString('base64url');

const CONTRACTOR_COUNT = Number(process.env.SEED_CONTRACTOR_COUNT || 120);
const STAFF_COUNT = Number(process.env.SEED_STAFF_COUNT || 30);

const firstNames = [
  'محمد',
  'علی',
  'رضا',
  'حسین',
  'مهدی',
  'امیر',
  'حامد',
  'مجید',
  'آرمان',
  'سعید',
  'احمد',
  'فرهاد',
  'محسن',
  'مجتبی',
  'یاسر',
  'پویا',
  'کیوان',
  'سروش',
];

const lastNames = [
  'محمدی',
  'رضایی',
  'احمدی',
  'کریمی',
  'حسینی',
  'جعفری',
  'اکبری',
  'موسوی',
  'صادقی',
  'مرادی',
  'رحیمی',
  'قاسمی',
  'نوری',
  'عباسی',
  'کاظمی',
];

const companyNames = [
  'صنایع غذایی پیشوا',
  'شرکت تولیدی پارس صنعت',
  'صنایع فلزی آریا',
  'شرکت بسته‌بندی نوین شرق',
  'گروه صنعتی سپهر',
  'صنایع پلاستیک البرز',
  'شرکت تولیدی قطعات خودرو',
  'صنایع شیمیایی بهاران',
  'شرکت فرآورده‌های غذایی دشت',
  'تولیدی ماشین‌سازی ایران',
];

const businessTypes = [
  'تولیدی',
  'صنعتی',
  'غذایی',
  'فلزی',
  'شیمیایی',
  'بسته‌بندی',
  'پلاستیک',
  'قطعات خودرو',
  'نساجی',
  'انبارداری',
];

const streets = [
  'خیابان صنعت، خیابان یکم',
  'بلوار تولید، خیابان سوم',
  'فاز یک، خیابان اصلی',
  'فاز دو، خیابان تلاش',
  'خیابان کارآفرین، پلاک ۱۲',
  'محدوده توسعه صنعتی، قطعه ۲۵',
];

const waterStates = [
  'normal',
  'damaged',
  'needs-review',
  'disconnected',
  'connected',
];

const staffRoles = [
  'employee',
  'employee',
  'employee',
  'security',
  'accountant',
  'boardmember',
];

const pick = (array, index) => array[index % array.length];

const makeName = (index) =>
  `${pick(firstNames, index)} ${pick(lastNames, index * 3)}`;

const makePhone = (prefix, index) =>
  `${prefix}${String(index).padStart(7, '0')}`;

const makeJalaliDate = (index) => {
  const year = 1401 + (index % 5);
  const month = String((index % 12) + 1).padStart(2, '0');
  const day = String((index % 28) + 1).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const buildContractor = (index) => {
  const isChild = index % 6 === 1;
  const owner = isChild ? index - 1 : index;
  const isLegal = owner % 4 === 0;
  const isActive = index % 7 !== 0;
  const contractNumber = 880000 + index;

  const chargeDebt = index % 5 === 0 ? 0 : (index % 17) * 1250000;

  const waterDebt = index % 4 === 0 ? 0 : (index % 13) * 350000;

  const hasExitPermit = chargeDebt === 0 && waterDebt === 0;

  const area = [120, 250, 480, 750, 1200, 2500, 5000, 8500, 12000, 18000][
    index % 10
  ];

  const waterBranchSize = pick([0, 0, 0.5, 1, 1.5, 2, 3, 4], index);

  const hasOneContract = index % 6 > 1 || (!isChild && index + 1 >= CONTRACTOR_COUNT);

  return {
    name: isLegal ? pick(companyNames, owner) : makeName(owner),

    otherNames: isLegal
      ? `نماینده قانونی ${makeName(index + 20)}`
      : index % 3 === 0
        ? `نام مستعار ${makeName(index + 40)}`
        : '',

    title: isLegal ? 'شرکت' : owner % 2 === 0 ? 'آقای' : 'خانم',

    phoneNumber: makePhone('0998', 1000001 + owner),

    naturalOrLegal: isLegal ? 'legal' : 'natural',

    nationalId: seedNationalId(owner + 1, isLegal),

    role: 'contractor',

    password: makePassword(),

    isActive,

    businessType: pick(businessTypes, index),

    contactInfo: isLegal
      ? {
          name: makeName(index + 50),
          position: pick(
            ['مدیرعامل', 'رئیس هیئت‌مدیره', 'نماینده قانونی', 'مدیر کارخانه'],
            index,
          ),
        }
      : undefined,

    contractNumber,

    area,

    hasOneContract,

    // طبق ساختار فعلی مدل:
    // برای قراردادهای چندگانه، شماره قرارداد مادر
    // در رکورد مادر برابر شماره قرارداد خودش است.
    parentContractNumber: hasOneContract ? undefined : 880000 + owner,

    calculatedChargeDebt: chargeDebt,

    calculatedWaterBillDebt: waterDebt,

    hasExitPermit,

    temporaryExitPermit: !hasExitPermit ? makeJalaliDate(index) : undefined,

    waterBranchSize,

    contractStartDate: makeJalaliDate(index),

    latestWaterCounterState: pick(waterStates, index),

    address: `شهرک صنعتی پیشوا، ${pick(streets, index)}، واحد ${index + 1}`,

    plateNumber:
      index % 5 === 0 ? '' : `ایران ${10 + (index % 90)} - ${100 + index}`,
  };
};

const buildStaff = (index) => {
  const role = pick(staffRoles, index);

  return {
    name: makeName(index + 100),

    otherNames: index % 4 === 0 ? `نام دوم ${makeName(index + 150)}` : '',

    title: index % 2 === 0 ? 'آقای' : 'خانم',

    phoneNumber: makePhone('0997', 1000001 + index),

    naturalOrLegal: 'natural',

    nationalId: seedNationalId(index + 100000),

    role,

    password: makePassword(),

    isActive: index % 8 !== 0,
  };
};

const seedUsers = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;

    if (!mongoUri) {
      throw new Error('MongoDB connection string is missing.');
    }

    if (![CONTRACTOR_COUNT, STAFF_COUNT].every(n => Number.isInteger(n) && n >= 0 && n < 100000)) {
      throw new Error('Invalid seed counts.');
    }

    const users = [];

    for (let i = 0; i < CONTRACTOR_COUNT; i++) {
      users.push(buildContractor(i));
    }

    for (let i = 0; i < STAFF_COUNT; i++) {
      users.push(buildStaff(i));
    }

    for (const data of users) {
      const user = new User(data);
      await user.validate();
      if (data.role === 'contractor') {
        await new Contract({ ...contractData(data), user: user._id }).validate();
      }
      for (const date of [data.contractStartDate, data.temporaryExitPermit]) {
        if (date && !isValidJalaliDate(date)) throw new Error('Invalid seed date');
      }
    }
    console.log('Validated:', users.length);
    if (process.argv.includes('--dry-run')) return;
    await mongoose.connect(mongoUri);
    let created = 0;
    let skipped = 0;
    let failed = 0;

    for (const userData of users) {
      try {
        const contractor = userData.role === 'contractor';
        const number = userData.contractNumber;
        const existing = await User.findOne({ phoneNumber: userData.phoneNumber });
        const child = contractor && !userData.hasOneContract && number !== userData.parentContractNumber;
        if ((existing && !child) || (contractor && (
          await Contract.exists({ contractNumber: number }) ||
          await User.collection.findOne({ contractNumber: number }, { projection: { _id: 1 } })
        ))) {
          skipped++;
          continue;
        }
        if (child) {
          if (!existing || existing.nationalId !== userData.nationalId ||
              !(await Contract.exists({
                user: existing._id, isPrimary: true, contractNumber: userData.parentContractNumber,
              }))) {
            throw new Error('Matching primary contract missing');
          }
          await addContract(existing, userData);
        } else {
          await createAccount(userData, contractor ? userData : null);
        }

        created++;
      } catch (error) {
        failed++;
        process.exitCode = 1;

        console.error(`Failed: ${userData.name} | ${error.message}`);
      }
    }

    console.log('\n========== SEED REPORT ==========');
    console.log(`Requested: ${users.length}`);
    console.log(`Created:   ${created}`);
    console.log(`Skipped:   ${skipped}`);
    console.log(`Failed:    ${failed}`);
    console.log('================================\n');
  } catch (error) {
    process.exitCode = 1;
    console.error('Seeder error:', error);
  } finally {
    await mongoose.disconnect();
  }
};

seedUsers();
