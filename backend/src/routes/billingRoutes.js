import { Router } from 'express';
import BillingRecord from '../models/BillingRecord.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { getBillingSummary } from '../services/billingService.js';

const router = Router();

router.use(requireAuth);

// GET /api/billing/summary — Global summary for admin, tenant-scoped for tenant
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const scopedTenantId = req.user.role === 'tenant' ? req.user.tenantId : (req.query.tenantId || null);
    const summary = await getBillingSummary(scopedTenantId);
    return res.json(summary);
  })
);

// GET /api/billing/records — Closed BillingRecord history
router.get(
  '/records',
  asyncHandler(async (req, res) => {
    const query = {};
    if (req.user.role === 'tenant') {
      query.tenantId = req.user.tenantId;
    } else if (req.query.tenantId) {
      query.tenantId = String(req.query.tenantId);
    }
    if (req.query.vmId) {
      query.vmId = String(req.query.vmId);
    }

    const records = await BillingRecord.find(query).sort({ periodEnd: -1 }).limit(200);
    return res.json({ records, count: records.length });
  })
);

export default router;
