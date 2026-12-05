import { Router } from 'express';
import {
  getAuthOptions,
  getCurrentUser,
  login,
  logout,
  register,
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

  return router;
};

export default createAuthRouter();
