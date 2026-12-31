import { Router } from 'express';
import Tenant from '../models/Tenant.js';
import VirtualMachine from '../models/VirtualMachine.js';
import VMEvent from '../models/VMEvent.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth, requireRole, canAccessTenant } from '../middleware/auth.js';
import { getTenantBill } from '../services/billingService.js';
import cloudConfig from '../config/cloudConfig.js';

const router = Router();

router.use(requireAuth);

// GET /api/tenants — Admin lists all tenants with VM counts, usage, and billing
router.get(
  '/',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const tenants = await Tenant.find().sort({ createdAt: -1 });
    const asOf = new Date();

    const enriched = await Promise.all(
      tenants.map(async (tenant) => {
        const vms = await VirtualMachine.find({ tenantId: tenant.tenantId });
        const runningVms = vms.filter((v) => v.status === cloudConfig.vmStates.RUNNING);
        const stoppedVms = vms.filter((v) => v.status === cloudConfig.vmStates.STOPPED);
        const terminatedVms = vms.filter((v) => v.status === cloudConfig.vmStates.TERMINATED);

        const usedVcpu = runningVms.reduce((s, v) => s + v.vcpu, 0);
        const usedRamGb = runningVms.reduce((s, v) => s + v.ramGb, 0);

        const bill = await getTenantBill(tenant.tenantId, asOf);
        const lastEvent = await VMEvent.findOne({ tenantId: tenant.tenantId }).sort({ timestamp: -1 });

        return {
          ...tenant.toObject(),
          vmCount: vms.length,
          runningVmCount: runningVms.length,
          stoppedVmCount: stoppedVms.length,
          terminatedVmCount: terminatedVms.length,
          usedVcpu,
          usedRamGb,
          totalBill: bill.totalCost,
          cpuCost: bill.cpuCost,
          ramCost: bill.ramCost,
          totalRunningHours: bill.totalRunningHours,
          lastActivityAt: lastEvent?.timestamp || tenant.createdAt,
          lastActivityDescription: lastEvent?.description || 'Tenant registered.',
        };
      })
    );

    return res.json({ tenants: enriched, count: enriched.length });
  })
);

// GET /api/tenants/:id — Single tenant profile (admin or owning tenant)
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!canAccessTenant(req.user, req.params.id)) {
      return res.status(403).json({
        error: 'Forbidden. You can only access your own tenant profile.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }
    const tenant = await Tenant.findOne({ tenantId: req.params.id });
    if (!tenant) {
      return res.status(404).json({ error: `Tenant "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }
    return res.json({ tenant });
  })
);

// GET /api/tenants/:id/bill — Mandatory tenant billing endpoint (strictly isolated)
router.get(
  '/:id/bill',
  asyncHandler(async (req, res) => {
    if (!canAccessTenant(req.user, req.params.id)) {
      return res.status(403).json({
        error: 'Forbidden. Tenants can only view their own billing information.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }
    const bill = await getTenantBill(req.params.id);
    return res.json(bill);
  })
);

// GET /api/tenants/:id/activity — Recent events for a tenant
router.get(
  '/:id/activity',
  asyncHandler(async (req, res) => {
    if (!canAccessTenant(req.user, req.params.id)) {
      return res.status(403).json({
        error: 'Forbidden. Tenants can only view their own activity.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const events = await VMEvent.find({ tenantId: req.params.id })
      .sort({ timestamp: -1 })
      .limit(limit);
    return res.json({ events, count: events.length });
  })
);

export default router;
