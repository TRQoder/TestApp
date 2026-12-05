import { Router } from 'express';
import mongoose from 'mongoose';
import { getDbStatus } from '../config/db.js';

const router = Router();

router.get('/', async (_req, res) => {
  const db = getDbStatus();
  let pingOk = false;

  if (db.readyState === 1 && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping();
      pingOk = true;
    } catch {
      pingOk = false;
    }
  }

  const healthy = db.readyState === 1 && pingOk;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    service: 'classtest-api',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      ...db,
      ping: pingOk,
    },
  });
});

export default router;
