import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from './models/User.js';

dotenv.config({ path: './config/config.env' });

const PASSWORD = 'Test@123456';

const seedUsers = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);

    console.log('Connected to MongoDB');

    const users = [];

    const roles = [
      'contractor',
      'employee',
      'accountant',
      'security',
      'boardmember',
    ];

    const firstNames = [
      'علی',
      'محمد',
      'رضا',
      'حسین',
      'مهدی',
      'سروش',
      'امیر',
      'حامد',
      'مجید',
      'آرمان',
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
    ];

    for (let i = 1; i <= 40; i++) {
      const role = roles[(i - 1) % roles.length];
      const isContractor = role === 'contractor';

      const isLegal = isContractor && i % 2 === 0;

      users.push({
        name: isLegal
          ? `شرکت آزمایشی شماره ${i}`
          : `${firstNames[i % firstNames.length]} ${lastNames[i % lastNames.length]}`,

        otherNames: isLegal ? 'نماینده آزمایشی' : '',

        title: isLegal ? 'شرکت' : 'آقای',

        phoneNumber: `09990000${String(i).padStart(3, '0')}`,

        naturalOrLegal: isLegal ? 'legal' : 'natural',

        nationalId: String(1000000000 + i),

        role,

        password: PASSWORD,

        isActive: i % 4 !== 0,

        ...(isContractor && {
          businessType: 'تولیدی',
          contactInfo: isLegal
            ? {
                name: `نماینده ${i}`,
                position: 'مدیرعامل',
              }
            : undefined,

          contractNumber: 1000 + i,
          area: 500 + i * 100,
          hasOneContract: i % 3 !== 0,
          parentContractNumber: i % 3 !== 0 ? undefined : 1000 + i - 1,

          contractStartDate: '1404-01-01',
          address: `شهرک صنعتی پیشوا، خیابان ${i}`,
          plateNumber: `ایران ${i}`,
        }),
      });
    }

    let createdCount = 0;

    for (const userData of users) {
      const exists = await User.findOne({
        phoneNumber: userData.phoneNumber,
      });

      if (exists) continue;

      await User.create(userData);
      createdCount++;
    }

    console.log(`${createdCount} test users created successfully.`);
  } catch (error) {
    console.error('Seeder error:', error);
  } finally {
    await mongoose.disconnect();
  }
};

seedUsers();
