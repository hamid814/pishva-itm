import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Role from '../models/Role.js';
import { assignedRoles } from '../utils/userRoles.js';
import { hasPermission } from '../rbac.js';

export const protect = async (req, res, next) => {
  try {
    const token = req.cookies?.token;

    if (!token) {
      return res.status(401).json({
        ok: false,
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

    if ((decoded.version ?? 0) !== user.sessionVersion) {
      return res.status(401).json({ ok: false, message: 'دوباره وارد حساب کاربری شوید.' });
    }

    if (!user.isActive) {
      return res.status(403).json({
        ok: false,
        message: 'حساب کاربری شما غیرفعال است.',
      });
    }

    req.user = user;
    req.roleCatalog = await Role.catalog();
    req.actorRoles = assignedRoles(user, req.roleCatalog);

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

export const authorize = (...permissions) => {
  return (req, res, next) => {
    if (!permissions.some(permission => hasPermission(req.actorRoles, permission))) {
      return res.status(403).json({
        success: false,
        message: 'شما مجوز دسترسی به این بخش را ندارید.',
      });
    }

    next();
  };
};
