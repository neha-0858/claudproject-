import { Router } from 'express';
import Host from '../models/Host.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getAllHosts, getClusterStats } from '../services/hostService.js';
import { consolidateCluster } from '../services/consolidationService.js';
import { captureHostMetricsSnapshot, getHostHeatmapData } from '../services/metricService.js';
import { recordEvent, actorFromUser } from '../services/eventService.js';

const router = Router();

router.use(requireAuth);

// GET /api/hosts — List all physical hosts with computed free capacity and utilization
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const hosts = await getAllHosts();
    return res.json({ hosts, count: hosts.length });
  })
);

// GET /api/hosts/stats — Cluster-wide CPU/RAM aggregate statistics
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const stats = await getClusterStats();
    return res.json({ stats });
  })
);

// GET /api/hosts/metrics — Time-series utilization heatmap data
router.get(
  '/metrics',
  asyncHandler(async (req, res) => {
    const limit = Math.min(24, Math.max(4, Number(req.query.limit) || 12));
    const heatmap = await getHostHeatmapData(limit);
    return res.json(heatmap);
  })
);

// POST /api/hosts/metrics/snapshot — Admin captures an immediate utilization snapshot
router.post(
  '/metrics/snapshot',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const snapshots = await captureHostMetricsSnapshot();
    return res.status(201).json({ snapshots, count: snapshots.length });
  })
);

// POST /api/hosts/consolidate — Admin workload consolidation & simulated energy estimate
router.post(
  '/consolidate',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const result = await consolidateCluster(req.user);
    return res.json(result);
  })
);

// POST /api/hosts/:id/power — Admin power on/off empty host
router.post(
  '/:id/power',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { action } = req.body || {};
    const host = await Host.findOne({ hostId: req.params.id });
    if (!host) {
      return res.status(404).json({ error: `Host "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }

    if (action === 'off') {
      if (host.runningVmCount > 0) {
        return res.status(409).json({
          error: `Cannot power off ${host.hostId} while ${host.runningVmCount} VM(s) are running on it.`,
          code: 'HOST_NOT_EMPTY',
        });
      }
      host.status = 'powered_off';
      host.lastPowerChangeAt = new Date();
      await host.save();
      await recordEvent({
        ...actorFromUser(req.user),
        hostId: host.hostId,
        eventType: 'HOST_POWER_OFF',
        severity: 'warning',
        description: `Host ${host.hostId} manually powered off by administrator.`,
      });
      return res.json({ host });
    }

    if (action === 'on') {
      host.status = 'active';
      host.lastPowerChangeAt = new Date();
      await host.save();
      await recordEvent({
        ...actorFromUser(req.user),
        hostId: host.hostId,
        eventType: 'HOST_POWER_ON',
        severity: 'info',
        description: `Host ${host.hostId} manually powered on by administrator.`,
      });
      return res.json({ host });
    }

    return res.status(400).json({ error: 'Invalid power action. Use "on" or "off".', code: 'VALIDATION_ERROR' });
  })
);

export default router;
