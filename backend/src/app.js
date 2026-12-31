import express from 'express';
import cors from 'cors';

import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import vmRoutes from './routes/vmRoutes.js';
import hostRoutes from './routes/hostRoutes.js';
import tenantRoutes from './routes/tenantRoutes.js';
import eventRoutes from './routes/eventRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import billingRoutes from './routes/billingRoutes.js';
import autoscalingRoutes from './routes/autoscalingRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server requests (curl, Postman, health monitors) with no Origin header
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        // Allow Vercel preview deployments if wildcard pattern configured
        const wildcardMatch = allowedOrigins.some((allowed) => {
          if (!allowed.includes('*')) return false;
          const regex = new RegExp(`^${allowed.replace(/\./g, '\\.').replace(/\*/g, '.*')}$`);
          return regex.test(origin);
        });
        if (wildcardMatch) return callback(null, true);
        return callback(new Error(`CORS policy blocked origin: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Root metadata
  app.get('/', (req, res) => {
    res.json({
      name: 'NimbusLab - Mini IaaS Cloud Management Console API',
      status: 'running',
      health: '/health',
    });
  });

  // Public hackathon health endpoint
  app.use('/', healthRoutes);

  // REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/vms', vmRoutes);
  app.use('/api/hosts', hostRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/autoscaling', autoscalingRoutes);
  app.use('/api/ai', aiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
