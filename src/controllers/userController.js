import User from '../models/User.js';
import { isValidJalaliDate } from '../utils/date.js';

// Create User
export const createUser = async (req, res) => {
  try {
    const {
      name,
      otherNames,
      title,
      phoneNumber,
      naturalOrLegal,
      nationalId,
      businessType,
      contactInfoName,
      contactInfoPosition,
      address,
      plateNumber,
      isActive,
      role,
      password,
      contractNumber,
      area,
      hasOneContract,
      parentContractNumber,
      contractStartDate,
    } = req.body;

    // Required fields
    if (
      !name ||
      !title ||
      !phoneNumber ||
      !naturalOrLegal ||
      !nationalId ||
      !role ||
      !password
    ) {
      return res.status(400).json({
        ok: false,
        message: 'لطفاً تمام فیلدهای الزامی را تکمیل کنید.',
      });
    }

    if (req.user.role === 'admin' && role !== 'contractor') {
      return res.status(403).json({
        message: 'شما مجاز به ایجاد این نقش نیستید.',
      }); //todo: test this feature, admin can just add contractor not other roles
    }

    // Validate contractor information
    if (role === 'contractor') {
      if (!contractNumber || !area) {
        return res.status(400).json({
          ok: false,
          message: 'شماره قرارداد و مساحت الزامی هستند.',
        });
      }

      if (hasOneContract === false && !parentContractNumber) {
        return res.status(400).json({
          ok: false,
          message: 'شماره قرارداد مادر الزامی است.',
        });
      }
    }

    // Validate Jalali date
    if (contractStartDate && !isValidJalaliDate(contractStartDate)) {
      return res.status(400).json({
        onwebkittransitionend: false,
        message: 'تاریخ شروع قرارداد معتبر نیست.',
      });
    }

    // Check duplicate phone number
    const existingUser = await User.findOne({ phoneNumber });

    if (existingUser) {
      return res.status(409).json({
        ok: false,
        message: 'این شماره موبایل قبلاً ثبت شده است.',
      });
    }

    const userData = {
      name,
      otherNames,
      title,
      phoneNumber,
      naturalOrLegal,
      nationalId,
      role,
      password,
    };

    if (role === 'contractor') {
      Object.assign(userData, {
        businessType,
        contactInfo:
          naturalOrLegal === 'legal'
            ? {
                name: contactInfoName,
                position: contactInfoPosition,
              }
            : undefined,
        address,
        plateNumber,
        isActive: isActive === 'true' || isActive === true,
        contractNumber,
        area,
        hasOneContract: hasOneContract === 'true' || hasOneContract === true,
        parentContractNumber:
          hasOneContract === 'false' || hasOneContract === false
            ? parentContractNumber
            : undefined,
        contractStartDate,
      });
    }

    const user = await User.create(userData);

    return res.status(201).json({
      ok: true,
      message: 'کاربر با موفقیت ایجاد شد.',
      user: {
        id: user._id,
        name: user.name,
        phoneNumber: user.phoneNumber,
        role: user.role,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      if (error.keyPattern?.contractNumber) {
        return res.status(409).json({
          ok: false,
          message: 'این شماره قرارداد قبلاً ثبت شده است.',
        });
      }

      if (error.keyPattern?.phoneNumber) {
        return res.status(409).json({
          ok: false,
          message: 'این شماره موبایل قبلاً ثبت شده است.',
        });
      }
    }

    if (error.name === 'ValidationError') {
      return res.status(400).json({
        ok: false,
        message: error.message,
      });
    }

    console.error('Create User Error:', error);

    return res.status(500).json({
      ok: false,
      message: 'خطای سرور هنگام ایجاد کاربر.',
    });
  }
};

export const getUsers = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = '',
      role = '',
      isActive,
    } = req.query;

    const query = {};

    if (search.trim()) {
      const searchRegex = new RegExp(
        search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i',
      );

      query.$or = [
        { name: searchRegex },
        { otherNames: searchRegex },
        { phoneNumber: searchRegex },
        { nationalId: searchRegex },
      ];
    }

    if (role) {
      query.role = role;
    }

    if (isActive !== undefined) {
      query.isActive = isActive === 'true';
    }

    const currentPage = Math.max(1, Number(page));
    const pageSize = Math.min(100, Math.max(1, Number(limit)));

    const [users, total] = await Promise.all([
      User.find(query)
        .select('-password')
        .sort({ contractNumber: 1 })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),

      User.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      users,
      pagination: {
        total,
        page: currentPage,
        limit: pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    console.error('Get users error:', error);

    return res.status(500).json({
      success: false,
      message: 'خطا در دریافت لیست کاربران',
    });
  }
};
