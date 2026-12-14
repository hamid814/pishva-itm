import User from '../models/User.js';
import { normalizeDigits } from '../utils/normalize.js';
import { normalizeNationalId } from '../utils/iranianId.js';
import { isValidJalaliDate } from '../utils/date.js';
import mongoose from 'mongoose';

// undefined means omitted, null means invalid.
const parseBoolean = (value) => {
  if (value === undefined) return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return null;
};

const invalidBoolean = (res) =>
  res.status(400).json({
    ok: false,
    message: 'وضعیت فعالیت و تک‌قراردادی فقط مقدار true یا false می‌پذیرند.',
  });

const parseContractNumber = (value) => {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const digits = normalizeDigits(value).trim();
  const number = Number(digits);
  return /^\d+$/.test(digits) && Number.isSafeInteger(number) && number > 0
    ? number
    : null;
};

const parentError = async (number, parent, nationalId) => {
  if (!parent) return 'شماره قرارداد مادر باید عدد صحیح مثبت و معتبر باشد.';
  if (parent === number) return null;
  const exists = await User.exists({
    role: 'contractor',
    contractNumber: parent,
    hasOneContract: false,
    parentContractNumber: parent,
    nationalId: normalizeNationalId(nationalId),
  });
  return exists ? null : 'قرارداد مادر با این شماره و شناسه ملی پیدا نشد.';
};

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
      role,
      password,
      area,
      contractStartDate,
    } = req.body;

    const isActive = parseBoolean(req.body.isActive);
    const hasOneContract = parseBoolean(req.body.hasOneContract);
    if (isActive === null || hasOneContract === null) return invalidBoolean(res);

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
    const contractNumber = parseContractNumber(req.body.contractNumber);
    const parentContractNumber = parseContractNumber(req.body.parentContractNumber);
    if (role === 'contractor') {
      if (!contractNumber || !area) {
        return res.status(400).json({
          ok: false,
          message: 'شماره قرارداد باید عدد صحیح مثبت و معتبر باشد و مساحت الزامی است.',
        });
      }

      if (hasOneContract === false) {
        const message = await parentError(contractNumber, parentContractNumber, nationalId);
        if (message) return res.status(400).json({ ok: false, message });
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
      isActive,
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
        contractNumber,
        area,
        hasOneContract,
        parentContractNumber: hasOneContract === false ? parentContractNumber : undefined,
        contractStartDate,
      });
    }

    const user = await User.create(userData);

    const createdUser = user.toObject();
    delete createdUser.password;

    return res.status(201).json({
      ok: true,
      message: 'کاربر با موفقیت ایجاد شد.',
      user: createdUser,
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
      const searchTerm = normalizeDigits(search.trim());

      const searchRegex = new RegExp(
        searchTerm
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\d/g, (d) => '[' + d + '۰۱۲۳۴۵۶۷۸۹'[d] + '٠١٢٣٤٥٦٧٨٩'[d] + ']'),
        'i',
      );

      query.$or = [
        { name: searchRegex },
        { otherNames: searchRegex },
        { phoneNumber: searchRegex },
        { nationalId: searchRegex },
      ];

      const contractNumber = Number(searchTerm);

      if (searchTerm !== '' && Number.isSafeInteger(contractNumber)) {
        query.$or.push({ contractNumber });
      }
    }

    if (role) {
      query.role = role;
    }

    if (isActive !== undefined) {
      query.isActive = parseBoolean(isActive);
      if (query.isActive === null) return invalidBoolean(res);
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

// Update User
export const updateUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        ok: false,
        message: 'شناسه کاربر معتبر نیست.',
      });
    }

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({
        ok: false,
        message: 'کاربر موردنظر پیدا نشد.',
      });
    }

    // Admin can only edit contractors
    if (req.user.role === 'admin' && user.role !== 'contractor') {
      return res.status(403).json({
        ok: false,
        message: 'شما مجاز به ویرایش این کاربر نیستید.',
      });
    }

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
      contractNumber,
      area,
      parentContractNumber,
      contractStartDate,
    } = req.body;

    const isActive = parseBoolean(req.body.isActive);
    const hasOneContract = parseBoolean(req.body.hasOneContract);
    if (isActive === null || hasOneContract === null) return invalidBoolean(res);

    // Common fields
    if (contractNumber !== undefined &&
        parseContractNumber(contractNumber) !== user.contractNumber) {
      return res.status(400).json({ ok: false, message: 'شماره قرارداد قابل تغییر نیست.' });
    }
    const wasPrimary = user.role === 'contractor' && !user.hasOneContract &&
      user.parentContractNumber === user.contractNumber;
    const commonFields = {
      name,
      otherNames,
      title,
      phoneNumber,
      naturalOrLegal,
      nationalId,
    };

    Object.entries(commonFields).forEach(([key, value]) => {
      if (value !== undefined) {
        user[key] = value;
      }
    });

    if (isActive !== undefined) {
      user.isActive = isActive;
    }

    // Contractor fields
    if (user.role === 'contractor') {
      const contractorFields = {
        businessType,
        address,
        plateNumber,
        area,
        contractStartDate,
      };

      Object.entries(contractorFields).forEach(([key, value]) => {
        if (value !== undefined) {
          user[key] = value;
        }
      });

      if (naturalOrLegal === 'legal' || user.naturalOrLegal === 'legal') {
        user.contactInfo = {
          name: contactInfoName ?? user.contactInfo?.name,
          position: contactInfoPosition ?? user.contactInfo?.position,
        };
      } else {
        user.contactInfo = undefined;
      }

      if (hasOneContract !== undefined) {
        user.hasOneContract = hasOneContract;
      }

      if (user.hasOneContract) {
        user.parentContractNumber = undefined;
      } else {
        const parent = parentContractNumber === undefined
          ? user.parentContractNumber
          : parseContractNumber(parentContractNumber);
        const message = await parentError(user.contractNumber, parent, user.nationalId);
        if (message) return res.status(400).json({ ok: false, message });
        user.parentContractNumber = parent;
      }

      if (wasPrimary && (user.isModified('nationalId') ||
          user.parentContractNumber !== user.contractNumber) &&
          await User.exists({
            role: 'contractor',
            parentContractNumber: user.contractNumber,
            _id: { $ne: user._id },
          })) {
        return res.status(409).json({
          ok: false,
          message: 'ابتدا قراردادهای فرزند را به مادر دیگری منتقل کنید.',
        });
      }

      if (
        !user.contractNumber ||
        !user.area ||
        (!user.hasOneContract && !(user.parentContractNumber > 0))
      ) {
        return res.status(400).json({
          ok: false,
          message: 'اطلاعات قرارداد و مساحت را به‌درستی تکمیل کنید.',
        });
      }

      if (
        user.contractStartDate &&
        !isValidJalaliDate(user.contractStartDate)
      ) {
        return res.status(400).json({
          ok: false,
          message: 'تاریخ شروع قرارداد معتبر نیست.',
        });
      }
    }

    await user.save();

    const updatedUser = user.toObject();
    delete updatedUser.password;

    return res.status(200).json({
      ok: true,
      message: 'اطلاعات کاربر با موفقیت ویرایش شد.',
      user: updatedUser,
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

    if (error.name === 'ValidationError' || error.name === 'CastError') {
      return res.status(400).json({
        ok: false,
        message: error.message,
      });
    }

    console.error('Update User Error:', error);

    return res.status(500).json({
      ok: false,
      message: 'خطای سرور هنگام ویرایش کاربر.',
    });
  }
};
