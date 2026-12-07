import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { emitToUser } from '../services/realtime.js';

const BCRYPT_ROUNDS = 10;
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (user) =>
  jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

const getCookieOptions = ({ includeMaxAge = true } = {}) => ({
  httpOnly: true,
  sameSite: env.cookieSameSite,
  secure: env.cookieSecure,
  path: '/',
  ...(includeMaxAge ? { maxAge: COOKIE_MAX_AGE_MS } : {}),
});

const setAuthCookie = (res, token) => {
  res.cookie(env.cookieName, token, getCookieOptions());
};

export const getAuthOptions = (_req, res) => {
  res.json({
    requiresTeacherInviteCode: Boolean(env.teacherInviteCode),
  });
};

export const register = async (req, res, next) => {
  try {
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = req.body?.role;
    const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';

    if (rawName.length < 2 || rawName.length > 80) {
      return res.status(400).json({ error: 'Full name must be between 2 and 80 characters' });
    }

    if (!EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    if (role !== 'student' && role !== 'teacher') {
      return res.status(400).json({ error: 'Role must be student or teacher' });
    }

    if (role === 'teacher' && env.teacherInviteCode && inviteCode !== env.teacherInviteCode) {
      return res.status(403).json({ error: 'Valid teacher invite code is required' });
    }

    const existing = await User.findOne({ email: rawEmail }).select('_id');
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await User.create({
      name: rawName,
      email: rawEmail,
      passwordHash,
      role,
    });

    const token = signToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({
      user: user.toSafeObject(),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    return next(err);
  }
};

export const login = async (req, res, next) => {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email: rawEmail }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);
    setAuthCookie(res, token);

    return res.status(200).json({
      user: user.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
};

export const logout = (_req, res) => {
  res.clearCookie(env.cookieName, getCookieOptions({ includeMaxAge: false }));
  return res.status(200).json({ message: 'Logged out' });
};

const signSocketToken = (user) =>
  jwt.sign(
    {
      sub: user.id || user._id.toString(),
      role: user.role,
      purpose: 'socket',
    },
    env.jwtSecret,
    { expiresIn: '5m' }
  );

const resolvePublicSocketUrl = (req) => {
  if (env.socketPublicUrl) {
    return env.socketPublicUrl;
  }
  if (!env.serveClient && env.renderExternalUrl) {
    return env.renderExternalUrl;
  }
  if (env.nodeEnv === 'production' && !env.serveClient) {
    const host = (req.get('host') || '').trim();
    if (host) {
      const forwardedProto = (req.get('x-forwarded-proto') || '').split(',')[0].trim();
      const proto = forwardedProto || req.protocol || 'https';
      return `${proto}://${host}`;
    }
  }
  return null;
};

export const getCurrentUser = (req, res) => {
  return res.status(200).json({
    user: req.user,
  });
};

export const getSocketToken = (req, res) => {
  return res.status(200).json({
    token: signSocketToken(req.user),
    socketUrl: resolvePublicSocketUrl(req),
  });
};

export const updateProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!user) {
      return res.status(404).json({ error: 'Account not found' });
    }

    const hasName = req.body?.name !== undefined;
    const hasEmail = req.body?.email !== undefined;
    const rawNewPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';

    if (!hasName && !hasEmail && !rawNewPassword) {
      return res.status(400).json({ error: 'Provide profile fields to update' });
    }

    if (hasName) {
      const cleanName = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (cleanName.length < 2 || cleanName.length > 80) {
        return res.status(400).json({ error: 'Full name must be between 2 and 80 characters' });
      }
      user.name = cleanName;
    }

    if (hasEmail) {
      const cleanEmail =
        typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!EMAIL_REGEX.test(cleanEmail)) {
        return res.status(400).json({ error: 'Please enter a valid email address' });
      }
      if (cleanEmail !== user.email) {
        const duplicate = await User.findOne({
          email: cleanEmail,
          _id: { $ne: user._id },
        }).select('_id');
        if (duplicate) {
          return res.status(409).json({ error: 'An account with this email already exists' });
        }
        user.email = cleanEmail;
      }
    }

    if (rawNewPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required to set a new password' });
      }
      const passwordMatches = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!passwordMatches) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }
      if (rawNewPassword.length < 8 || rawNewPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be at least 8 characters' });
      }
      user.passwordHash = await bcrypt.hash(rawNewPassword, BCRYPT_ROUNDS);
    }

    await user.save();
    const safeUser = user.toSafeObject();
    emitToUser(user._id, 'profile:updated', { user: safeUser });

    return res.status(200).json({
      user: safeUser,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    return next(err);
  }
};
