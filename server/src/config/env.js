import dotenv from 'dotenv';

dotenv.config();

const parsePort = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parseOrigins = (rawValue, fallback) => {
  const entries = String(rawValue || fallback || '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return entries.length > 0 ? entries : [fallback];
};

const normalizeSameSite = (rawValue) => {
  const normalized = String(rawValue || 'lax').trim().toLowerCase();
  return ['lax', 'strict', 'none'].includes(normalized) ? normalized : 'lax';
};

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'classtest-dev-secret');
const rawMongoUri = (process.env.MONGODB_URI || '').trim();

if (nodeEnv === 'production' && !jwtSecret) {
  throw new Error('JWT_SECRET must be set in production');
}

if (nodeEnv === 'production' && !rawMongoUri) {
  throw new Error('MONGODB_URI must be set in production');
}

const clientOrigins = parseOrigins(process.env.CLIENT_ORIGIN, 'http://localhost:5005');
const cookieSameSite = normalizeSameSite(process.env.COOKIE_SAME_SITE);

export const env = {
  port: parsePort(process.env.PORT, 5000),
  nodeEnv,
  mongoUri: rawMongoUri || 'mongodb://127.0.0.1:27017/classtest',
  clientOrigin: clientOrigins[0],
  clientOrigins,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieName: 'classtest_token',
  cookieSameSite,
  cookieSecure: nodeEnv === 'production' || cookieSameSite === 'none',
  trustProxy: process.env.TRUST_PROXY === 'true',
  serveClient: process.env.SERVE_CLIENT === 'true',
  teacherInviteCode: (process.env.TEACHER_INVITE_CODE || '').trim(),
};
