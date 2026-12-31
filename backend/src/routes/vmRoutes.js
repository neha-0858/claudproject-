import { Router } from 'express';
import VirtualMachine from '../models/VirtualMachine.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth, requireRole, canAccessTenant } from '../middleware/auth.js';
import { createVm, startVm, stopVm, terminateVm, migrateVm } from '../services/vmService.js';
import { getVmBill } from '../services/billingService.js';

const router = Router();

router.use(requireAuth);

// GET /api/vms — List VMs (strictly scoped by tenant for non-admins)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { status, tenantId, hostId, search } = req.query;
    const query = {};

    if (req.user.role === 'tenant') {
      // Backend-enforced tenant isolation
      query.tenantId = req.user.tenantId;
    } else if (tenantId) {
      query.tenantId = String(tenantId);
    }

    if (status) query.status = String(status);
    if (hostId) query.hostId = String(hostId);
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: rx }, { vmId: rx }, { osImage: rx }, { hostId: rx }];
    }

    const vms = await VirtualMachine.find(query).sort({ createdAt: -1 });
    return res.json({ vms, count: vms.length });
  })
);

// GET /api/vms/:id — Fetch single VM and its live billing breakdown
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const vm = await VirtualMachine.findOne({ vmId: req.params.id });
    if (!vm) {
      return res.status(404).json({ error: `VM "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }
    if (!canAccessTenant(req.user, vm.tenantId)) {
      return res.status(403).json({
        error: 'Forbidden. You cannot view virtual machines belonging to another tenant.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }
    const billing = await getVmBill(vm);
    return res.json({ vm, billing });
  })
);

// POST /api/vms — Provision a new VM using the active placement policy
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, tenantId, osImage, vcpu, ramGb, startImmediately = true } = req.body || {};

    // Tenants may only create VMs under their own tenantId
    const resolvedTenantId =
      req.user.role === 'admin' ? (tenantId || req.user.tenantId) : req.user.tenantId;

    if (!resolvedTenantId) {
      return res.status(400).json({
        error: 'A valid tenantId is required to provision a VM.',
        code: 'VALIDATION_ERROR',
      });
    }

    if (req.user.role === 'tenant' && tenantId && tenantId !== req.user.tenantId) {
      return res.status(403).json({
        error: 'Forbidden. Tenants can only provision VMs in their own tenant account.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }

    const vm = await createVm(
      {
        name,
        tenantId: resolvedTenantId,
        osImage,
        vcpu,
        ramGb,
        startImmediately: Boolean(startImmediately),
      },
      req.user
    );

    return res.status(201).json({ vm });
  })
);

// PATCH /api/vms/:id — Lifecycle transitions (start/stop/terminate) or admin migrate
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const vm = await VirtualMachine.findOne({ vmId: req.params.id });
    if (!vm) {
      return res.status(404).json({ error: `VM "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }

    if (!canAccessTenant(req.user, vm.tenantId)) {
      return res.status(403).json({
        error: 'Forbidden. You cannot modify virtual machines belonging to another tenant.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }

    const { action, status, targetHostId, hostId } = req.body || {};
    const normalizedAction = String(action || '').toLowerCase();
    const targetStatus = String(status || '').toLowerCase();

    if (normalizedAction === 'migrate' || (targetHostId || (hostId && hostId !== vm.hostId))) {
      if (req.user.role !== 'admin') {
        return res.status(403).json({
          error: 'Forbidden. Live migration is restricted to administrators.',
          code: 'FORBIDDEN',
        });
      }
      const result = await migrateVm(vm, targetHostId || hostId, req.user);
      return res.json(result);
    }

    if (normalizedAction === 'start' || targetStatus === 'running') {
      const result = await startVm(vm, req.user);
      return res.json(result);
    }

    if (normalizedAction === 'stop' || targetStatus === 'stopped') {
      const updated = await stopVm(vm, req.user);
      return res.json({ vm: updated });
    }

    if (normalizedAction === 'terminate' || targetStatus === 'terminated') {
      const updated = await terminateVm(vm, req.user);
      return res.json({ vm: updated });
    }

    return res.status(400).json({
      error: 'Provide a valid action ("start", "stop", "terminate", "migrate") or status ("Running", "Stopped", "Terminated").',
      code: 'VALIDATION_ERROR',
    });
  })
);

// POST /api/vms/:id/migrate — Dedicated admin live migration endpoint
router.post(
  '/:id/migrate',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const vm = await VirtualMachine.findOne({ vmId: req.params.id });
    if (!vm) {
      return res.status(404).json({ error: `VM "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }
    const { targetHostId } = req.body || {};
    const result = await migrateVm(vm, targetHostId, req.user);
    return res.json(result);
  })
);

// DELETE /api/vms/:id — Terminates a VM
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const vm = await VirtualMachine.findOne({ vmId: req.params.id });
    if (!vm) {
      return res.status(404).json({ error: `VM "${req.params.id}" not found.`, code: 'NOT_FOUND' });
    }
    if (!canAccessTenant(req.user, vm.tenantId)) {
      return res.status(403).json({
        error: 'Forbidden. You cannot terminate virtual machines belonging to another tenant.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }
    const updated = await terminateVm(vm, req.user);
    return res.json({ vm: updated, message: `VM ${vm.vmId} terminated.` });
  })
);

export default router;
