import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getSystemSettings, setActivePlacementPolicy } from '../services/settingsService.js';
import { getPublicConfig } from '../config/cloudConfig.js';

const router = Router();

router.use(requireAuth);

// GET /api/settings — Active placement policy + public central cloud configuration
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getSystemSettings();
    return res.json({
      placementPolicy: settings.placementPolicy,
      updatedBy: settings.updatedBy,
      updatedAt: settings.updatedAt,
      config: getPublicConfig(),
    });
  })
);

// PATCH /api/settings/policy — Admin switches between Best-Fit and First-Fit
router.patch(
  '/policy',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { placementPolicy, policy } = req.body || {};
    const target = placementPolicy || policy;
    const updated = await setActivePlacementPolicy(target, req.user);
    return res.json({
      placementPolicy: updated.placementPolicy,
      updatedBy: updated.updatedBy,
      updatedAt: updated.updatedAt,
    });
  })
);

export default router;
