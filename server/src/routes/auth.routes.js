import { Router } from 'express';
import {
  getAuthOptions,
  getCurrentUser,
  getSocketToken,
  login,
  logout,
  register,
  updateProfile,
} from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';

export const createAuthRouter = ({ rateLimiter = authRateLimiter } = {}) => {
  const router = Router();

  router.get('/options', getAuthOptions);
  router.post('/register', rateLimiter, register);
  router.post('/login', rateLimiter, login);
  router.post('/logout', logout);
  router.get('/me', authenticate, getCurrentUser);
  router.get('/socket-token', authenticate, getSocketToken);
  router.patch('/profile', authenticate, updateProfile);

  return router;
};

export default createAuthRouter();
