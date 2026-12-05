import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';

const execFileAsync = promisify(execFile);

const startServer = async (app) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

describe('Deployment Readiness: CORS, Root Route, Cookie Auth & Production Env Guards', () => {
  let server;
  let baseUrl;
  const createdUserIds = [];
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  before(async () => {
    await connectDB(env.mongoUri);
    const app = createApp();
    ({ server, baseUrl } = await startServer(app));
  });

  after(async () => {
    if (createdUserIds.length > 0) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('serves API status JSON at root path when SERVE_CLIENT is false', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.service, 'classtest-api');
    assert.equal(body.status, 'ok');
    assert.equal(body.health, '/api/health');
  });

  it('allows configured client origin with credentials and omits CORS headers for unknown origins', async () => {
    const allowedOrigin = env.clientOrigin;
    const okPreflight = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'OPTIONS',
      headers: {
        Origin: allowedOrigin,
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert.equal(okPreflight.headers.get('access-control-allow-origin'), allowedOrigin);
    assert.equal(okPreflight.headers.get('access-control-allow-credentials'), 'true');

    const blockedPreflight = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://untrusted.example.com',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert.equal(blockedPreflight.headers.get('access-control-allow-origin'), null);
  });

  it('sets and clears auth cookie across register, /auth/me, and logout', async () => {
    const email = `deploy_${suffix}@test.local`;
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: env.clientOrigin,
      },
      body: JSON.stringify({
        name: 'Deploy Check User',
        email,
        password: 'Password123!',
        role: 'student',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    createdUserIds.push(regBody.user.id);

    const setCookies = regRes.headers.getSetCookie?.() || [];
    const authSetCookie = setCookies.find((c) => c.startsWith(`${env.cookieName}=`)) || '';
    assert.ok(authSetCookie.includes('HttpOnly'));
    const cookiePair = authSetCookie.split(';')[0];

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Cookie: cookiePair,
        Origin: env.clientOrigin,
      },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.email, email);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        Origin: env.clientOrigin,
      },
    });
    assert.equal(logoutRes.status, 200);
    const clearCookies = logoutRes.headers.getSetCookie?.() || [];
    const clearedHeader = clearCookies.find((c) => c.startsWith(`${env.cookieName}=`)) || '';
    assert.ok(clearedHeader.includes('HttpOnly'));
  });

  it('fails fast in NODE_ENV=production if JWT_SECRET or MONGODB_URI is missing', async () => {
    const envFileUrl = pathToFileURL(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/config/env.js')
    ).href;

    await assert.rejects(
      () =>
        execFileAsync(
          process.execPath,
          ['--input-type=module', '-e', `import ${JSON.stringify(envFileUrl)};`],
          {
            cwd: os.tmpdir(),
            env: {
              PATH: process.env.PATH,
              NODE_ENV: 'production',
            },
          }
        ),
      (err) => err.code !== 0 && /JWT_SECRET must be set in production/.test(err.stderr || '')
    );

    await assert.rejects(
      () =>
        execFileAsync(
          process.execPath,
          ['--input-type=module', '-e', `import ${JSON.stringify(envFileUrl)};`],
          {
            cwd: os.tmpdir(),
            env: {
              PATH: process.env.PATH,
              NODE_ENV: 'production',
              JWT_SECRET: 'test-production-secret-123456',
            },
          }
        ),
      (err) => err.code !== 0 && /MONGODB_URI must be set in production/.test(err.stderr || '')
    );
  });
});
