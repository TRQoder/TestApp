import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import healthRoutes from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import teacherClassroomRoutes from './routes/teacherClassroom.routes.js';
import teacherTestRoutes from './routes/teacherTest.routes.js';
import teacherAttemptRoutes from './routes/teacherAttempt.routes.js';
import { createStudentClassroomRouter } from './routes/studentClassroom.routes.js';
import studentTestRoutes from './routes/studentTest.routes.js';
import studentAttemptRoutes from './routes/studentAttempt.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistDir = path.resolve(__dirname, '../../client/dist');

export const createApp = ({ authLimiter, joinLimiter, mountRoutes } = {}) => {
  const app = express();

  if (env.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: env.serveClient ? false : undefined,
      crossOriginResourcePolicy: env.serveClient ? 'same-origin' : 'cross-origin',
    })
  );
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (!requestOrigin) {
          return callback(null, true);
        }
        const normalizedOrigin = requestOrigin.trim().replace(/\/+$/, '');
        return callback(null, env.clientOrigins.includes(normalizedOrigin));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRoutes);
  app.use('/api/auth', createAuthRouter({ rateLimiter: authLimiter }));
  app.use('/api/teacher/classrooms', teacherClassroomRoutes);
  app.use('/api/teacher/tests', teacherTestRoutes);
  app.use('/api/teacher/attempts', teacherAttemptRoutes);
  app.use('/api/student/classrooms', createStudentClassroomRouter({ rateLimiter: joinLimiter }));
  app.use('/api/student/tests', studentTestRoutes);
  app.use('/api/student/attempts', studentAttemptRoutes);

  if (typeof mountRoutes === 'function') {
    mountRoutes(app);
  }

  if (env.serveClient && fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get(/^(?!\/(?:api|socket\.io)(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.status(200).json({
        service: 'classtest-api',
        status: 'ok',
        health: '/api/health',
      });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
