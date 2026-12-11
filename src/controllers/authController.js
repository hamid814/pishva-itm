import User from '../models/User.js';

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

    const token = user.getSignedJwtToken();

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      message: 'ورود موفقیت‌آمیز بود.',
      user: {
        id: user._id,
        name: user.name,
        phoneNumber: user.phoneNumber,
        role: user.role,
      },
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
    success: true,
    user: {
      id: req.user._id,
      name: req.user.name,
      phoneNumber: req.user.phoneNumber,
      role: req.user.role,
    },
  });
};
