import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';

const startTestServer = async (app) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
};

describe('Phase 1: Server & Health API', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    ({ server, baseUrl } = await startTestServer(app));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/api/unknown-route`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.match(body.error, /Route not found/);
  });

  it('returns 503 degraded health when MongoDB is disconnected', async () => {
    await disconnectDB();
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.status, 'degraded');
    assert.equal(body.service, 'classtest-api');
    assert.equal(body.database.state, 'disconnected');
    assert.equal(body.database.ping, false);
  });

  it('connects to MongoDB and returns 200 ok on /api/health', async (t) => {
    try {
      await connectDB(env.mongoUri);
    } catch (err) {
      t.diagnostic(`MongoDB unavailable: ${err.message}`);
      assert.fail(`MongoDB connection required for Phase 1 verification: ${err.message}`);
    }

    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.database.state, 'connected');
    assert.equal(body.database.ping, true);
  });
});
