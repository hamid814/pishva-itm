import User from '../models/User.js';
import Contract, { parseContractNumber } from '../models/Contract.js';
import {
  addContract, createAccount, editableUser, withContracts,
  saveAccountAndContract, saveWithFirstContract,
} from '../utils/contracts.js';
import { canManage, requestedRoles, roleCodes } from '../utils/userRoles.js';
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

const parentError = async (number, parent, nationalId) => {
  if (!parent) return 'شماره قرارداد مادر باید عدد صحیح مثبت و معتبر باشد.';
  if (parent === number) return null;
  const exists = await User.collection.findOne({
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
      password,
      area,
      contractStartDate,
    } = req.body;

    const isActive = parseBoolean(req.body.isActive);
    const hasOneContract = parseBoolean(req.body.hasOneContract);
    if (isActive === null || hasOneContract === null) return invalidBoolean(res);

    const assignment = requestedRoles(req.body, req.roleCatalog);
    if (!assignment) {
      return res.status(400).json({ ok: false, message: 'نقش‌ها نامعتبر، غیرفعال یا تکراری هستند.' });
    }
    const { role, roles } = assignment;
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

    if (!canManage(req.actorRoles, assignment, req.roleCatalog, 'create')) {
      return res.status(403).json({
        message: 'شما مجاز به ایجاد این نقش نیستید.',
      });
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

      if (hasOneContract === false && parentContractNumber !== contractNumber) {
        return res.status(400).json({ message: 'قرارداد بعدی را به حساب مالک موجود اضافه کنید.' });
      }
    }

    // Validate Jalali date
    if (contractStartDate && !isValidJalaliDate(contractStartDate)) {
      return res.status(400).json({
        ok: false,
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
      roles,
      password,
      isActive,
    };

    if (role === 'contractor' && naturalOrLegal === 'legal') {
      userData.contactInfo = { name: contactInfoName, position: contactInfoPosition };
    }
    const first = role === 'contractor'
      ? { contractNumber, area, contractStartDate, businessType, address, plateNumber }
      : null;
    const { user, contracts } = await createAccount(userData, first);
    const createdUser = withContracts(user.toObject(), contracts);
    createdUser.canEdit = canManage(req.actorRoles, user, req.roleCatalog, 'update');
    createdUser.roles = roleCodes(user, req.roleCatalog);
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
        const match = await Contract.findOne({ contractNumber }).select('user').lean();
        if (match) query.$or.push({ _id: match.user });
      }
    }

    if (role) {
      const selected = req.roleCatalog.find(r => r.code === role);
      if (!selected) return res.status(400).json({ message: 'نقش نامعتبر است.' });
      query.$and = [{ $or: [
        { roles: selected._id },
        { roles: { $exists: false }, role },
      ] }];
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
        .sort({ contractNumber: 1, _id: 1 })
        .skip((currentPage - 1) * pageSize)
        .limit(pageSize)
        .lean(),

      User.countDocuments(query),
    ]);

    const contracts = await Contract.find({ user: { $in: users.map(u => u._id) } })
      .sort({ isPrimary: -1, contractNumber: 1 }).lean();
    const grouped = new Map();
    for (const contract of contracts) {
      const key = String(contract.user);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(contract);
    }

    return res.status(200).json({
      success: true,
      users: users.map(user => ({
        ...withContracts(user, grouped.get(String(user._id)) ?? []),
        roles: roleCodes(user, req.roleCatalog),
        canEdit: canManage(req.actorRoles, user, req.roleCatalog, 'update'),
      })),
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

export const createAdditionalContract = async (req, res) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
      return res.status(400).json({ message: 'شناسه مالک معتبر نیست.' });
    }
    const user = await User.findById(req.params.id);
    if (!user || user.role !== 'contractor') {
      return res.status(404).json({ message: 'مالک قرارداد پیدا نشد.' });
    }
    if (!canManage(req.actorRoles, user, req.roleCatalog, 'update')) {
      return res.status(403).json({ message: 'اجازه افزودن قرارداد به این حساب را ندارید.' });
    }
    const { contractNumber, area, address, businessType, plateNumber, contractStartDate } = req.body;
    const contract = await addContract(user, {
      contractNumber, area, address, businessType, plateNumber, contractStartDate,
    });
    return res.status(201).json({ contract });
  } catch (error) {
    if (error.code === 'PRIMARY_REQUIRED') return res.status(409).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: 'شماره قرارداد تکراری است.' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    return res.status(500).json({ message: 'ثبت قرارداد انجام نشد.' });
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

    const user = editableUser(await User.findById(id));

    if (!user) {
      return res.status(404).json({
        ok: false,
        message: 'کاربر موردنظر پیدا نشد.',
      });
    }

    if (!canManage(req.actorRoles, user, req.roleCatalog, 'update')) {
      return res.status(403).json({
        ok: false,
        message: 'شما مجاز به ویرایش این کاربر نیستید.',
      });
    }

    const wasContractor = roleCodes(user, req.roleCatalog).includes('contractor');
    let addingContractor = false;
    if (req.body.roles !== undefined || req.body.role !== undefined) {
      const assignment = requestedRoles(req.body, req.roleCatalog);
      if (!assignment) {
        return res.status(400).json({ ok: false, message: 'نقش‌ها نامعتبر، غیرفعال یا تکراری هستند.' });
      }
      if (!canManage(req.actorRoles, assignment, req.roleCatalog, 'update')) {
        return res.status(403).json({ ok: false, message: 'اجازه اختصاص این نقش‌ها را ندارید.' });
      }
      addingContractor = !wasContractor && assignment.role === 'contractor';
      if (addingContractor && !canManage(req.actorRoles, assignment, req.roleCatalog, 'create')) {
        return res.status(403).json({ message: 'اجازه ثبت اولین قرارداد را ندارید.' });
      }
      if (wasContractor && assignment.role !== 'contractor' &&
          (user.contractNumber || await Contract.exists({ user: user._id }))) {
        return res.status(409).json({ message: 'تا زمانی که کاربر مالک قرارداد است، حذف نقش پیمانکار ممکن نیست.' });
      }
      user.set(assignment);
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

    const contracts = user.role === 'contractor' && !user.contractNumber
      ? await Contract.find({ user: user._id }).sort({ isPrimary: -1, contractNumber: 1 })
      : [];
    const firstContract = addingContractor && !user.contractNumber && !contracts.length;
    if (firstContract) {
      if (req.body.contractId !== undefined || !parseContractNumber(contractNumber) ||
          !['string', 'number'].includes(typeof area) || !Number.isFinite(Number(area)) ||
          Number(area) < 0.01) {
        return res.status(400).json({ message: 'برای افزودن نقش پیمانکار، شماره و مساحت معتبر اولین قرارداد الزامی است.' });
      }
      contracts.push(new Contract({ user: user._id, contractNumber, isPrimary: true }));
    }
    const contract = req.body.contractId === undefined
      ? contracts.find(c => c.isPrimary)
      : contracts.find(c => String(c._id) === req.body.contractId);
    if ((user.role === 'contractor' && !user.contractNumber && !contract) ||
        (req.body.contractId !== undefined && !contract)) {
      return res.status(404).json({ message: 'قرارداد متعلق به این حساب پیدا نشد.' });
    }
    const target = contract ?? user;
    // Common fields
    if (contractNumber !== undefined &&
        parseContractNumber(contractNumber) !== target.contractNumber) {
      return res.status(400).json({ ok: false, message: 'شماره قرارداد قابل تغییر نیست.' });
    }
    const wasPrimary = !contract && user.role === 'contractor' && !user.hasOneContract &&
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
          target[key] = value;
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

      if (contract) {
        const primary = contracts.find(c => c.isPrimary);
        if ((hasOneContract !== undefined && hasOneContract !== (contracts.length === 1)) ||
            (parentContractNumber !== undefined &&
             parseContractNumber(parentContractNumber) !== primary?.contractNumber)) {
          return res.status(400).json({ message: 'وضعیت قرارداد از قراردادهای مالک تعیین می‌شود.' });
        }
      } else {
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
            await User.collection.findOne({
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
      }

      if (
        target.contractStartDate &&
        !isValidJalaliDate(target.contractStartDate)
      ) {
        return res.status(400).json({
          ok: false,
          message: 'تاریخ شروع قرارداد معتبر نیست.',
        });
      }
    }

    await user.validate();
    if (firstContract) {
      await saveWithFirstContract(user, contract);
    } else if (contract?.isModified()) {
      await contract.validate();
      await saveAccountAndContract(user, contract);
    } else {
      await user.save();
    }

    const updatedUser = withContracts(user.toObject(), contracts.map(c => c.toObject()));
    updatedUser.canEdit = canManage(req.actorRoles, user, req.roleCatalog, 'update');
    updatedUser.roles = roleCodes(user, req.roleCatalog);
    delete updatedUser.password;

    return res.status(200).json({
      ok: true,
      message: 'اطلاعات کاربر با موفقیت ویرایش شد.',
      user: updatedUser,
    });
  } catch (error) {
    if (error.name === 'VersionError') {
      return res.status(409).json({ message: 'قرارداد تغییر کرده است. اطلاعات را دوباره دریافت کنید.' });
    }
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
