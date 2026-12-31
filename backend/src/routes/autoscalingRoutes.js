import { Router } from 'express';
import AutoScalingGroup from '../models/AutoScalingGroup.js';
import VirtualMachine from '../models/VirtualMachine.js';
import Tenant from '../models/Tenant.js';
import cloudConfig from '../config/cloudConfig.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateAsgId } from '../utils/ids.js';
import { evaluateAutoScalingGroup } from '../services/autoscalingService.js';
import { validateVmSpec } from '../services/vmService.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

// GET /api/autoscaling
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const groups = await AutoScalingGroup.find().sort({ createdAt: -1 });
    const enriched = await Promise.all(
      groups.map(async (g) => {
        const activeVmCount = await VirtualMachine.countDocuments({
          autoScalingGroupId: g.asgId,
          status: { $ne: cloudConfig.vmStates.TERMINATED },
        });
        return { ...g.toObject(), activeVmCount };
      })
    );
    return res.json({ groups: enriched, count: enriched.length });
  })
);

// POST /api/autoscaling
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, tenantId, cpuThresholdPct = 70, minVms = 1, maxVms = 5, cooldownSeconds = 120, template } =
      req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Auto Scaling Group name is required.', code: 'VALIDATION_ERROR' });
    }
    const tenant = await Tenant.findOne({ tenantId });
    if (!tenant) {
      return res.status(404).json({ error: `Tenant "${tenantId}" not found.`, code: 'NOT_FOUND' });
    }

    const specCheck = validateVmSpec({
      name: template?.namePrefix || 'asg-node',
      osImage: template?.osImage,
      vcpu: template?.vcpu,
      ramGb: template?.ramGb,
    });
    if (!specCheck.valid) {
      return res.status(400).json({ error: specCheck.errors.join(' '), code: 'VALIDATION_ERROR' });
    }

    const threshold = Number(cpuThresholdPct);
    const maxCount = Number(maxVms);
    const minCount = Number(minVms);
    const cooldown = Number(cooldownSeconds);

    if (threshold < 10 || threshold > 99) {
      return res.status(400).json({ error: 'CPU threshold must be between 10% and 99%.', code: 'VALIDATION_ERROR' });
    }
    if (maxCount < 1 || maxCount < minCount) {
      return res.status(400).json({ error: 'maxVms must be >= 1 and >= minVms.', code: 'VALIDATION_ERROR' });
    }

    const group = await AutoScalingGroup.create({
      asgId: generateAsgId(),
      name: String(name).trim(),
      tenantId,
      cpuThresholdPct: threshold,
      minVms: minCount,
      maxVms: maxCount,
      cooldownSeconds: Math.max(10, cooldown || 120),
      template: {
        namePrefix: specCheck.sanitized.name.slice(0, 32),
        vcpu: specCheck.sanitized.vcpu,
        ramGb: specCheck.sanitized.ramGb,
        osImage: specCheck.sanitized.osImage,
      },
    });

    return res.status(201).json({ group });
  })
);

// PATCH /api/autoscaling/:id
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const group = await AutoScalingGroup.findOne({ asgId: req.params.id });
    if (!group) {
      return res.status(404).json({ error: `Auto Scaling Group "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }
    const { enabled, cpuThresholdPct, maxVms, cooldownSeconds } = req.body || {};
    if (typeof enabled === 'boolean') group.enabled = enabled;
    if (cpuThresholdPct !== undefined) group.cpuThresholdPct = Math.min(99, Math.max(10, Number(cpuThresholdPct)));
    if (maxVms !== undefined) group.maxVms = Math.min(20, Math.max(1, Number(maxVms)));
    if (cooldownSeconds !== undefined) group.cooldownSeconds = Math.min(86400, Math.max(10, Number(cooldownSeconds)));
    await group.save();
    return res.json({ group });
  })
);

// DELETE /api/autoscaling/:id
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const deleted = await AutoScalingGroup.findOneAndDelete({ asgId: req.params.id });
    if (!deleted) {
      return res.status(404).json({ error: `Auto Scaling Group "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }
    return res.json({ message: `Auto Scaling Group ${req.params.id} deleted.` });
  })
);

// POST /api/autoscaling/:id/evaluate
router.post(
  '/:id/evaluate',
  asyncHandler(async (req, res) => {
    const result = await evaluateAutoScalingGroup(req.params.id, req.user);
    return res.json(result);
  })
);

export default router;
