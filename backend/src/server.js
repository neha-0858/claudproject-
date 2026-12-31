import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { bootstrapCoreData, seedDemoData } from './utils/seed.js';
import { captureHostMetricsSnapshot } from './services/metricService.js';
import { evaluateAllAutoScalingGroups } from './services/autoscalingService.js';

const PORT = Number(process.env.PORT) || 5000;
const METRIC_INTERVAL_SECONDS = Math.max(30, Number(process.env.METRIC_INTERVAL_SECONDS) || 300);

let metricTimer = null;

async function startServer() {
  await connectDatabase();
  console.log('[DB] Connected to MongoDB.');

  if (process.env.SEED_DEMO_DATA === 'true') {
    await seedDemoData();
  } else {
    await bootstrapCoreData();
  }

  // Capture an initial metric snapshot on boot
  await captureHostMetricsSnapshot().catch((err) => {
    console.warn('[Metrics] Initial snapshot skipped:', err.message);
  });

  // Periodic background monitoring for Heatmap snapshots & Auto Scaling Groups
  metricTimer = setInterval(async () => {
    try {
      await captureHostMetricsSnapshot();
      await evaluateAllAutoScalingGroups();
    } catch (err) {
      console.warn('[Monitor] Periodic tick error:', err.message);
    }
  }, METRIC_INTERVAL_SECONDS * 1000);

  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log(`[NimbusLab] Backend listening on port ${PORT}`);
    console.log(`[NimbusLab] Health endpoint: http://localhost:${PORT}/health`);
  });

  const shutdown = async () => {
    if (metricTimer) clearInterval(metricTimer);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[NimbusLab] Fatal startup error:', err.message);
  process.exit(1);
});
