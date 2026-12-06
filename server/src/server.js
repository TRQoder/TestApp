import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { reconcileExpiredAttempts } from './services/attemptScoring.js';
import { closeRealtime, initRealtime } from './services/realtime.js';
import { reconcileScheduledTests } from './services/testScheduling.js';

const startServer = async () => {
  try {
    await connectDB(env.mongoUri);

    await Promise.all([
      reconcileExpiredAttempts().catch((err) => {
        console.error('[reconcile] Initial expiry reconciliation error:', err.message);
      }),
      reconcileScheduledTests().catch((err) => {
        console.error('[reconcile] Initial scheduled test reconciliation error:', err.message);
      }),
    ]);

    const reconcileTimer = setInterval(() => {
      reconcileExpiredAttempts().catch((err) => {
        console.error('[reconcile] Periodic expiry reconciliation error:', err.message);
      });
      reconcileScheduledTests().catch((err) => {
        console.error('[reconcile] Periodic scheduled test reconciliation error:', err.message);
      });
    }, 30_000);
    reconcileTimer.unref();

    const app = createApp();
    const server = http.createServer(app);
    initRealtime(server);
    server.listen(env.port, () => {
      console.log(`[server] ClassTest API + Socket.IO listening on http://localhost:${env.port}`);
    });

    const shutdown = async (signal) => {
      console.log(`[server] ${signal} received, shutting down gracefully`);
      clearInterval(reconcileTimer);
      await closeRealtime().catch(() => {});
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('[server] Startup failed:', err.message);
    process.exit(1);
  }
};

startServer();
