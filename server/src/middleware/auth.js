import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';

const extractToken = (req) => {
  if (req.cookies && req.cookies[env.cookieName]) {
    return req.cookies[env.cookieName];
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }

  return null;
};

export const authenticate = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.purpose === 'socket') {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    const user = await User.findById(payload.sub).select('name email role createdAt');

    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }

    req.user = user.toSafeObject();
    return next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    return next(err);
  }
};

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
  }

  return next();
};
