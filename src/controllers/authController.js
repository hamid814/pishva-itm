import User from '../models/User.js';
import Role from '../models/Role.js';
import { assignedRoles } from '../utils/userRoles.js';

const publicUser = (user, roles, catalog) => ({
  id: user._id,
  name: user.name,
  phoneNumber: user.phoneNumber,
  role: user.role,
  roles: roles.map(r => r.code),
  roleOptions: catalog.map(({ code, name, isActive }) => ({ code, name, isActive })),
  permissions: [...new Set(roles.filter(r => r.isActive).flatMap(r => r.permissions))],
  isFirstLogin: user.isFirstLogin,
});

export function getMyProfile(req, res) {
  const { name, otherNames, naturalOrLegal, nationalId, phoneNumber, contactInfo } = req.user;
  res.set('Cache-Control', 'no-store').json({
    name, otherNames, naturalOrLegal, nationalId, phoneNumber,
    roles: req.actorRoles.filter(role => role.isActive).map(role => role.name),
    contacts: (contactInfo ?? []).map(({ name, position, phoneNumber }) => ({ name, position, phoneNumber })),
  });
}

// Login
export const login = async (req, res) => {
  try {
    const { phoneNumber, password } = req.body;

    if (!phoneNumber || !password) {
      return res.status(400).json({
        message: 'شماره موبایل و رمز عبور الزامی است.',
      });
    }

    const user = await User.findOne({ phoneNumber }).select('+password');

    if (!user) {
      return res.status(401).json({
        message: 'شماره موبایل یا رمز عبور اشتباه است.',
      });
    }

    const isMatch = await user.matchPassword(password);

    if (!isMatch) {
      return res.status(401).json({
        message: 'شماره موبایل یا رمز عبور اشتباه است.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        ok: false,
        message: 'حساب کاربری شما غیرفعال است.',
      });
    }

    const catalog = await Role.catalog();
    const roles = assignedRoles(user, catalog);
    setSession(res, user);

    return res.status(200).json({
      message: 'ورود موفقیت‌آمیز بود.',
      user: publicUser(user, roles, catalog),
    });
  } catch (error) {
    return res.status(500).json({
      message: 'خطای سرور',
      error: error.message,
    });
  }
};

function setSession(res, user) {
  res.cookie('token', user.getSignedJwtToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

// Logout
export const logout = (req, res) => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });

  return res.status(200).json({
    message: 'خروج موفقیت‌آمیز بود.',
  });
};

// Get Current User
export const getMe = async (req, res) => {
  return res.status(200).json({
    ok: true,
    user: publicUser(req.user, req.actorRoles, req.roleCatalog),
  });
};

export const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (
    typeof currentPassword !== 'string' ||
    !currentPassword ||
    typeof newPassword !== 'string' ||
    !newPassword.trim()
  ) {
    return res
      .status(400)
      .json({ message: 'رمز فعلی و رمز جدید را وارد کنید.' });
  }
  if (Buffer.byteLength(newPassword) > 72) {
    return res
      .status(400)
      .json({ message: 'رمز جدید نباید بیشتر از ۷۲ بایت باشد.' });
  }

  try {
    const user = await User.findById(req.user._id).select('+password');
    if (!user?.isActive) {
      return res.status(403).json({ message: 'حساب کاربری در دسترس نیست.' });
    }
    if (!(await user.matchPassword(currentPassword))) {
      return res.status(400).json({ message: 'رمز عبور فعلی اشتباه است.' });
    }
    if (await user.matchPassword(newPassword)) {
      return res
        .status(400)
        .json({ message: 'رمز جدید باید با رمز فعلی متفاوت باشد.' });
    }

    user.$where = { password: user.password };
    user.password = newPassword;
    user.sessionVersion += 1;
    user.isFirstLogin = false;
    await user.save();
    setSession(res, user);
    return res.json({ ok: true, user: publicUser(user, req.actorRoles, req.roleCatalog) });
  } catch {
    return res.status(500).json({ message: 'ذخیره رمز جدید انجام نشد.' });
  }
};
