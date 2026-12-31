import { Router } from 'express';
import VMEvent from '../models/VMEvent.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

// GET /api/events — Persistent event logs (admin sees all; tenant sees only their own)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { eventType, vmId, tenantId, hostId, severity, limit: rawLimit } = req.query;
    const query = {};

    if (req.user.role === 'tenant') {
      query.tenantId = req.user.tenantId;
    } else if (tenantId) {
      query.tenantId = String(tenantId);
    }

    if (eventType) query.eventType = String(eventType);
    if (vmId) query.vmId = String(vmId);
    if (hostId) query.hostId = String(hostId);
    if (severity) query.severity = String(severity);

    const limit = Math.min(500, Math.max(1, Number(rawLimit) || 100));
    const events = await VMEvent.find(query).sort({ timestamp: -1 }).limit(limit);

    return res.json({ events, count: events.length });
  })
);

export default router;
