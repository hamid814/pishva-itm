import User from '../models/User.js';
import Contract, { parseArea, parseContractNumber } from '../models/Contract.js';
import {
  hasContractBills, addContract, createAccount, editableUser, withContracts,
  saveAccountAndContract, saveInitialContracts,
} from '../utils/contracts.js';
import { canManage, requestedRoles, roleCodes } from '../utils/userRoles.js';
import { normalizeDigits } from '../utils/normalize.js';
import { isValidJalaliDate } from '../utils/date.js';
import mongoose from 'mongoose';
import { hasPermission, permissions } from '../rbac.js';
import { isId, subscriptionFields } from '../utils/subscriptionFields.js';

function canResetPassword(req, target) {
  if (!req.user?._id || String(req.user._id) === String(target._id)) return false;
  const active = code => req.actorRoles.some(r => r.isActive && r.code === code);
  if (active('superuser')) return true;
  return active('admin') && target.role === 'contractor' &&
    (target.roles === undefined || target.roles?.length === 1) &&
    roleCodes(target, req.roleCatalog)[0] === 'contractor';
}

export async function resetPassword(req, res) {
  const password = req.body?.password;
  if (typeof password !== 'string' || !password.trim() || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ message: 'رمز موقت را وارد کنید (حداکثر ۷۲ بایت).' });
  }
  if (!isId(req.params.id)) return res.status(400).json({ message: 'شناسه کاربر نامعتبر است.' });
  try {
    const user = await User.findById(req.params.id).select('+password');
    if (!user || !canResetPassword(req, user)) {
      return res.status(403).json({ message: 'اجازه بازنشانی رمز این کاربر را ندارید.' });
    }
    // Reject concurrent changes to the target's roles or credentials.
    user.$where = { role: user.role, roles: user.roles ?? { $exists: false }, password: user.password };
    if (password === user.password) return res.status(400).json({ message: 'رمز موقت نامعتبر است.' });
    user.password = password;
    user.sessionVersion += 1;
    user.isFirstLogin = true;
    await user.save({ validateModifiedOnly: true });
    return res.json({ ok: true });
  } catch (error) {
    if (error.name === 'DocumentNotFoundError') {
      return res.status(409).json({ message: 'اطلاعات کاربر تغییر کرده است. فهرست را تازه کنید.' });
    }
    return res.status(500).json({ message: 'بازنشانی رمز انجام نشد.' });
  }
}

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
    message: 'وضعیت فعالیت باید true یا false باشد.',
  });

function readContacts({ contactInfo, contactInfoName, contactInfoPosition }, existing = []) {
  let rows = contactInfo;
  if (rows === undefined) {
    if (contactInfoName === undefined && contactInfoPosition === undefined) return undefined;
    // Older clients edit only the first contact.
    const [first, ...rest] = existing.map(row => row.toObject());
    rows = [{
      ...first,
      name: contactInfoName ?? first?.name,
      position: contactInfoPosition ?? first?.position,
    }, ...rest];
  }
  const fields = ['name', 'position', 'phoneNumber'];
  if (!Array.isArray(rows) || rows.some(row =>
    !row || typeof row !== 'object' || Array.isArray(row) ||
    fields.some(key => row[key] != null && typeof row[key] !== 'string')
  )) return null;
  return rows.filter(row => fields.some(key => row[key]?.trim()));
}

function parseWater(water, actor, allowExisting) {
  if (water == null) return {};
  const existing = water.mode === 'existing';
  const permission = existing ? permissions.updateSubscriptions : permissions.createSubscriptions;
  if (!hasPermission(actor, permission)) {
    return { status: 403, problem: 'مجوز ثبت یا اتصال انشعاب را ندارید.' };
  }
  if (existing && allowExisting && isId(water.id)) return { water: { id: water.id } };
  if (water.mode === 'new') {
    const fields = subscriptionFields(water.fields);
    if (fields && !fields.contracts) return { water: { fields } };
  }
  return { problem: 'اطلاعات انشعاب معتبر نیست.' };
}

function parseInitialContracts(body, role, actor) {
  // Keep accepting the previous single-contract payload.
  const rows = body.contracts === undefined
    ? (role === 'contractor' ? [body] : [])
    : body.contracts;
  if (!Array.isArray(rows) || (role === 'contractor' && !rows.length)) {
    return { problem: 'برای طرف قرارداد حداقل یک قرارداد ثبت کنید.' };
  }
  if (role !== 'contractor' && rows.length) {
    return { problem: 'ثبت قرارداد نیازمند نقش طرف قرارداد است.' };
  }
  const initialContracts = [];
  const numbers = new Set();
  for (const [index, row] of rows.entries()) {
    const contractNumber = parseContractNumber(row?.contractNumber);
    const label = 'قرارداد ردیف ' + (index + 1).toLocaleString('fa-IR');
    let problem;
    if (!contractNumber) problem = 'شماره باید عدد صحیح مثبت باشد.';
    else if (numbers.has(contractNumber)) problem = 'شماره قرارداد تکراری است.';
    else if (parseArea(row.area) === null) {
      problem = 'مساحت باید حداقل ۰٫۰۱ متر مربع و حداکثر دو رقم اعشار داشته باشد.';
    } else if (row.contractStartDate &&
        !isValidJalaliDate(normalizeDigits(row.contractStartDate).trim())) {
      problem = 'تاریخ شروع قرارداد معتبر نیست.';
    }
    if (problem) return { problem: label + ' — ' + problem };
    numbers.add(contractNumber);
    const { area, contractStartDate, contractEndDate, businessType, address, plateNumber } = row;
    const parsed = parseWater(row.water, actor, false);
    if (parsed.problem) return parsed;
    initialContracts.push({ contractNumber, area, contractStartDate, contractEndDate, businessType, address, plateNumber,
      water: parsed.water });
  }
  return { initialContracts };
}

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
      password,
    } = req.body;

    const isActive = parseBoolean(req.body.isActive);
    if (isActive === null) return invalidBoolean(res);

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

    const { initialContracts, problem, status } = parseInitialContracts(req.body, role, req.actorRoles);
    if (problem) return res.status(status ?? 400).json({ ok: false, message: problem });

    // Check duplicate phone number
    const existingUser = await User.findOne({ phoneNumber });

    if (existingUser) {
      return res.status(409).json({
        ok: false,
        message: 'این شماره موبایل قبلاً ثبت شده است.',
      });
    }

    const userData = {
      economicCode: req.body.economicCode,
      postalCode: req.body.postalCode,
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
      userData.contactInfo = readContacts(req.body);
      if (userData.contactInfo === null) return res.status(400).json({ message: 'اطلاعات رابط‌ها نامعتبر است.' });
    }
    const { user, contracts } = await createAccount(userData, initialContracts, req.user?._id);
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
          message: error.keyValue?.contractNumber
            ? 'قرارداد شماره ' + error.keyValue.contractNumber + ' قبلاً ثبت شده است.'
            : 'این شماره قرارداد قبلاً ثبت شده است.',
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
      .sort({ contractNumber: 1 }).lean();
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
        canAddContract: user.role === 'contractor' && grouped.has(String(user._id)) &&
          canManage(req.actorRoles, user, req.roleCatalog, 'update') &&
          canManage(req.actorRoles, user, req.roleCatalog, 'create'),
        roles: roleCodes(user, req.roleCatalog),
        canEdit: canManage(req.actorRoles, user, req.roleCatalog, 'update'),
        canResetPassword: canResetPassword(req, user),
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
    const { contractNumber, area, address, businessType, plateNumber, contractStartDate, contractEndDate } = req.body;
    const parsed = parseWater(req.body.water, req.actorRoles, true);
    if (parsed.problem) return res.status(parsed.status ?? 400).json({ message: parsed.problem });
    const contract = await addContract(user, {
      contractNumber, area, address, businessType, plateNumber, contractStartDate, contractEndDate, water: parsed.water,
    }, req.user?._id);
    return res.status(201).json({ contract });
  } catch (error) {
    if (error.code === 'LEGACY_CONTRACT' || error.code === 'WATER_CONFLICT') return res.status(409).json({ message: error.message });
    if (error.name === 'VersionError') return res.status(409).json({ message: 'انشعاب تغییر کرده است. دوباره تلاش کنید.' });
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
          (user.contractNumber || await Contract.exists({ $or: [{ user: user._id }, { 'ownershipHistory.owner': user._id }] }))) {
        return res.status(409).json({ message: 'برای حفظ دسترسی به سوابق قرارداد، حذف نقش طرف قرارداد ممکن نیست.' });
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
      address,
      plateNumber,
      contractNumber,
      area,
      contractStartDate, contractEndDate,
    } = req.body;

    const isActive = parseBoolean(req.body.isActive);
    if (isActive === null) return invalidBoolean(res);

    const contracts = user.role === 'contractor' && !user.contractNumber
      ? await Contract.find({ user: user._id }).sort({ contractNumber: 1 })
      : [];
    const initializing = user.role === 'contractor' && !user.contractNumber && !contracts.length &&
      (addingContractor || req.body.contracts !== undefined);
    if (initializing && !addingContractor && !canManage(req.actorRoles, user, req.roleCatalog, 'create')) {
      return res.status(403).json({ message: 'اجازه ثبت قرارداد جایگزین را ندارید.' });
    }
    let initialRows;
    if (initializing) {
      if (req.body.contractId !== undefined) {
        return res.status(400).json({ message: 'برای ثبت قرارداد جدید شناسه قرارداد ارسال نکنید.' });
      }
      const { initialContracts, problem, status } = parseInitialContracts(req.body, 'contractor', req.actorRoles);
      if (problem) return res.status(status ?? 400).json({ ok: false, message: problem });
      initialRows = initialContracts;
      contracts.push(...initialContracts.map(row => new Contract({ ...row, user: user._id })));
    } else if (req.body.contracts !== undefined) {
      return res.status(400).json({ message: 'ثبت گروهی قرارداد فقط هنگام افزودن نقش طرف قرارداد مجاز است.' });
    }
    const changingContract = [area, contractNumber, businessType, address, plateNumber, contractStartDate, contractEndDate]
      .some(value => value !== undefined);
    const contract = req.body.contractId !== undefined
      ? contracts.find(c => String(c._id) === req.body.contractId)
      : contracts.length === 1 ? contracts[0] : undefined;
    if (req.body.contractId !== undefined && !contract) {
      return res.status(404).json({ message: 'قرارداد متعلق به این حساب پیدا نشد.' });
    }
    if (!initializing && user.role === 'contractor' && !user.contractNumber && !contract &&
        changingContract) {
      return res.status(400).json({ message: 'قرارداد موردنظر را برای ویرایش مشخص کنید.' });
    }
    const target = contract ?? user;
    // Common fields
    if (!initializing && contractNumber !== undefined &&
        parseContractNumber(contractNumber) !== target.contractNumber) {
      return res.status(400).json({ ok: false, message: 'شماره قرارداد قابل تغییر نیست.' });
    }
    const commonFields = {
      economicCode: req.body.economicCode,
      postalCode: req.body.postalCode,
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
    if (!initializing && user.role === 'contractor') {
      const contractorFields = {
        businessType,
        address,
        plateNumber,
        area,
        contractStartDate, contractEndDate,
      };

      Object.entries(contractorFields).forEach(([key, value]) => {
        if (value !== undefined) {
          target[key] = value;
        }
      });

      if (area !== undefined && target.isModified('area') && await hasContractBills(target._id)) {
        return res.status(409).json({ message: 'اصلاح مساحت پس از صدور قبض نیازمند بررسی است.' });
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

    if (user.role === 'contractor' && user.naturalOrLegal === 'legal') {
      const contacts = readContacts(req.body, user.contactInfo);
      if (contacts === null) return res.status(400).json({ message: 'اطلاعات رابط‌ها نامعتبر است.' });
      if (contacts !== undefined) user.contactInfo = contacts;
    } else {
      user.contactInfo = undefined;
    }
    await user.validate();
    if (initializing) {
      await saveInitialContracts(user, contracts, initialRows, req.user?._id);
    } else if (contract?.isModified()) {
      contract.$locals.actor = req.user?._id;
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
