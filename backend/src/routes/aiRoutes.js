import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { recommendVmSpec } from '../services/aiRecommendService.js';

const router = Router();

router.use(requireAuth);

// POST /api/ai/recommend — AI or rule-based VM specification recommendation
router.post(
  '/recommend',
  asyncHandler(async (req, res) => {
    const { prompt } = req.body || {};
    const recommendation = await recommendVmSpec(prompt);
    return res.json({ recommendation });
  })
);

export default router;
