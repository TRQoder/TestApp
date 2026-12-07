import http from "node:http";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { reconcileExpiredAttempts } from "./services/attemptScoring.js";
import { closeRealtime, initRealtime } from "./services/realtime.js";
import { reconcileScheduledTests } from "./services/testScheduling.js";

const startServer = async () => {
  try {
    await connectDB(env.mongoUri);

    await Promise.all([
      reconcileExpiredAttempts().catch((err) => {
        console.error(
          "[reconcile] Initial expiry reconciliation error:",
          err.message,
        );
      }),
      reconcileScheduledTests().catch((err) => {
        console.error(
          "[reconcile] Initial scheduled test reconciliation error:",
          err.message,
        );
      }),
    ]);

    const reconcileTimer = setInterval(() => {
      reconcileExpiredAttempts().catch((err) => {
        console.error(
          "[reconcile] Periodic expiry reconciliation error:",
          err.message,
        );
      });
      reconcileScheduledTests().catch((err) => {
        console.error(
          "[reconcile] Periodic scheduled test reconciliation error:",
          err.message,
        );
      });
    }, 30_000);
    reconcileTimer.unref();

    const app = createApp();
    const server = http.createServer(app);
    initRealtime(server);

    // server.listen(env.port, () => {
    //   console.log(
    //     `[server] ClassTest API + Socket.IO listening on http://localhost:${env.port}`,
    //   );
    // });

    server.listen(env.port, () => {
      console.log(
        `[server] ClassTest API + Socket.IO listening on http://localhost:${env.port}`,
      );

      if (process.env.RENDER_EXTERNAL_URL) {
        const healthUrl = `${process.env.RENDER_EXTERNAL_URL}/api/health`;
        console.log("[keep-alive] Started. First ping in 10 minutes.");

        setInterval(
          async () => {
            try {
              const response = await fetch(healthUrl, {
                signal: AbortSignal.timeout(30_000),
              });
              console.log(`[keep-alive] HTTP ${response.status}`);
            } catch (error) {
              console.error("[keep-alive] Ping failed:", error.message);
            }
          },
          10 * 60 * 1000,
        );
      }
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

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (err) {
    console.error("[server] Startup failed:", err.message);
    process.exit(1);
  }
};

startServer();
