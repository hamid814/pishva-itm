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

    const catalog = await Role.find().lean();
    const roles = assignedRoles(user, catalog);
    const token = user.getSignedJwtToken();

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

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

    user.password = newPassword;
    user.isFirstLogin = false;
    await user.save();
    return res.json({ ok: true, user: publicUser(user, req.actorRoles, req.roleCatalog) });
  } catch {
    return res.status(500).json({ message: 'ذخیره رمز جدید انجام نشد.' });
  }
};
