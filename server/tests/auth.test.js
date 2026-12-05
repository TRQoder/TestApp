import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { authenticate, requireRole } from '../src/middleware/auth.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { User } from '../src/models/User.js';

const extractCookie = (res) => {
  const setCookie = res.headers.getSetCookie?.() || [];
  const match = setCookie
    .map((entry) => entry.split(';')[0])
    .find((pair) => pair.startsWith(`${env.cookieName}=`));
  return match || '';
};

const startServer = async (app) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
  };
};

describe('Phase 2: Authentication & Role-Based Authorization', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const runSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const studentEmail = `student_${runSuffix}@test.classtest.local`;
  const teacherEmail = `teacher_${runSuffix}@test.classtest.local`;
  let studentCookie = '';
  let teacherCookie = '';

  before(async () => {
    await connectDB(env.mongoUri);

    const app = createApp({
      mountRoutes: (targetApp) => {
        targetApp.get('/api/test-rbac/teacher', authenticate, requireRole('teacher'), (req, res) => {
          res.json({ ok: true, role: req.user.role });
        });
        targetApp.get('/api/test-rbac/student', authenticate, requireRole('student'), (req, res) => {
          res.json({ ok: true, role: req.user.role });
        });
      },
    });

    ({ server, baseUrl } = await startServer(app));
  });

  after(async () => {
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('rejects invalid registration payloads', async () => {
    const shortPassRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Student',
        email: `invalid_${runSuffix}@test.local`,
        password: 'short',
        role: 'student',
      }),
    });
    assert.equal(shortPassRes.status, 400);

    const badRoleRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Admin Attempt',
        email: `admin_${runSuffix}@test.local`,
        password: 'Password123',
        role: 'admin',
      }),
    });
    assert.equal(badRoleRes.status, 400);
  });

  it('registers student and teacher accounts with hashed passwords and httpOnly cookies', async () => {
    const studentRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ananya Verma',
        email: studentEmail,
        password: 'Password123!',
        role: 'student',
      }),
    });
    assert.equal(studentRes.status, 201);
    const studentBody = await studentRes.json();
    assert.equal(studentBody.user.role, 'student');
    assert.equal(studentBody.user.email, studentEmail);
    assert.equal(studentBody.user.passwordHash, undefined);
    createdUserIds.push(studentBody.user.id);
    studentCookie = extractCookie(studentRes);
    assert.ok(studentCookie.startsWith(`${env.cookieName}=`));

    const storedStudent = await User.findById(studentBody.user.id).select('+passwordHash');
    assert.ok(storedStudent.passwordHash);
    assert.notEqual(storedStudent.passwordHash, 'Password123!');

    const teacherRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rajesh Sharma',
        email: teacherEmail,
        password: 'Password123!',
        role: 'teacher',
      }),
    });
    assert.equal(teacherRes.status, 201);
    const teacherBody = await teacherRes.json();
    assert.equal(teacherBody.user.role, 'teacher');
    createdUserIds.push(teacherBody.user.id);
    teacherCookie = extractCookie(teacherRes);
    assert.ok(teacherCookie.startsWith(`${env.cookieName}=`));
  });

  it('rejects duplicate email registration with 409', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Duplicate User',
        email: studentEmail,
        password: 'Password123!',
        role: 'student',
      }),
    });
    assert.equal(res.status, 409);
  });

  it('logs in valid users and rejects invalid credentials with generic 401', async () => {
    const badPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: studentEmail, password: 'WrongPassword!' }),
    });
    assert.equal(badPassRes.status, 401);
    const badPassBody = await badPassRes.json();

    const missingUserRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `missing_${runSuffix}@test.local`, password: 'Password123!' }),
    });
    assert.equal(missingUserRes.status, 401);
    const missingUserBody = await missingUserRes.json();
    assert.equal(badPassBody.error, missingUserBody.error);

    const okRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: studentEmail, password: 'Password123!' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.email, studentEmail);
    assert.equal(okBody.user.passwordHash, undefined);
  });

  it('returns current user on /api/auth/me and clears session on logout', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauthRes.status, 401);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.email, studentEmail);
    assert.equal(meBody.user.role, 'student');

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: studentCookie },
    });
    assert.equal(logoutRes.status, 200);
    const clearedCookie = extractCookie(logoutRes);
    assert.equal(clearedCookie, `${env.cookieName}=`);
  });

  it('enforces role-based authorization on protected routes', async () => {
    const noAuthTeacher = await fetch(`${baseUrl}/api/test-rbac/teacher`);
    assert.equal(noAuthTeacher.status, 401);

    const studentToTeacher = await fetch(`${baseUrl}/api/test-rbac/teacher`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentToTeacher.status, 403);

    const teacherToTeacher = await fetch(`${baseUrl}/api/test-rbac/teacher`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherToTeacher.status, 200);

    const teacherToStudent = await fetch(`${baseUrl}/api/test-rbac/student`, {
      headers: { Cookie: teacherCookie },
    });
    assert.equal(teacherToStudent.status, 403);

    const studentToStudent = await fetch(`${baseUrl}/api/test-rbac/student`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentToStudent.status, 200);
  });

  it('rate-limits auth endpoints when limit is exceeded', async () => {
    const strictLimiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    const limitedApp = createApp({ authLimiter: strictLimiter });
    const { server: limitedServer, baseUrl: limitedUrl } = await startServer(limitedApp);

    try {
      const r1 = await fetch(`${limitedUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@b.com', password: 'x' }),
      });
      assert.equal(r1.status, 401);

      const r2 = await fetch(`${limitedUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@b.com', password: 'x' }),
      });
      assert.equal(r2.status, 401);

      const r3 = await fetch(`${limitedUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@b.com', password: 'x' }),
      });
      assert.equal(r3.status, 429);
    } finally {
      await new Promise((resolve) => limitedServer.close(resolve));
    }
  });
});
