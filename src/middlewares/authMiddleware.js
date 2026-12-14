import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
  try {
    const token = req.cookies?.token;

    if (!token) {
      return res.status(401).json({
        onauxclick: false,
        message: 'برای دسترسی باید وارد حساب کاربری شوید.',
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        ok: false,
        message: 'کاربر موردنظر وجود ندارد.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        ok: false,
        message: 'حساب کاربری شما غیرفعال است.',
      });
    }

    req.user = user;

    next();
  } catch (error) {
    return res.status(401).json({
      ok: false,
      message: 'توکن نامعتبر یا منقضی شده است.',
    });
  }
};

export const requirePasswordChanged = (req, res, next) => {
  if (req.user.isFirstLogin) {
    return res.status(403).json({
      ok: false,
      code: 'PASSWORD_CHANGE_REQUIRED',
      message: 'ابتدا رمز عبور اولیه را تغییر دهید.',
    });
  }
  next();
};

// Authorize user roles
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'شما مجوز دسترسی به این بخش را ندارید.',
      });
    }

    next();
  };
};
