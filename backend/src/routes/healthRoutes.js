import { Router } from 'express';
import cloudConfig from '../config/cloudConfig.js';
import { getDatabaseStatus } from '../config/db.js';

const router = Router();

/**
 * Mandatory hackathon health check endpoint.
 * Returns roll number, problem number, commit SHA, and health status.
 */
router.get('/health', (req, res) => {
  const dbStatus = getDatabaseStatus();
  res.status(200).json({
    roll_no: process.env.ROLL_NO || cloudConfig.meta.rollNo,
    problem: cloudConfig.problemNumber,
    commit:
      process.env.GIT_COMMIT ||
      process.env.RENDER_GIT_COMMIT ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      cloudConfig.meta.commit,
    status: dbStatus === 'connected' ? 'healthy' : 'degraded',
    database: dbStatus,
    service: 'nimbuslab-backend',
    timestamp: new Date().toISOString(),
  });
});

export default router;
