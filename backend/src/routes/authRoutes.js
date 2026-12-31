import { Router } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Tenant from '../models/Tenant.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { generateTenantId, slugify } from '../utils/ids.js';
import { recordEvent } from '../services/eventService.js';

const router = Router();

// POST /api/auth/register — Register a new tenant user and isolated Tenant workspace
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email, password, tenantName, department } = req.body || {};

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const cleanTenantName = String(tenantName || `${cleanName}'s Lab`).trim();
    const cleanDepartment = String(department || 'Computer Science & Engineering').trim();

    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.', code: 'VALIDATION_ERROR' });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'A valid email address is required.', code: 'VALIDATION_ERROR' });
    }
    if (cleanPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.', code: 'VALIDATION_ERROR' });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.', code: 'EMAIL_EXISTS' });
    }

    const tenantId = generateTenantId();
    const baseSlug = slugify(cleanTenantName) || tenantId;
    const existingSlug = await Tenant.findOne({ slug: baseSlug });
    const slug = existingSlug ? `${baseSlug}-${tenantId.slice(-4)}` : baseSlug;

    const tenant = await Tenant.create({
      tenantId,
      name: cleanTenantName,
      slug,
      department: cleanDepartment,
      contactEmail: cleanEmail,
      status: 'active',
    });

    const passwordHash = await bcrypt.hash(cleanPassword, 10);

    // Public registration always creates a tenant role (never admin) to prevent privilege escalation
    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      passwordHash,
      role: 'tenant',
      tenantId: tenant.tenantId,
      lastLoginAt: new Date(),
    });

    await recordEvent({
      actorType: 'tenant',
      actorId: user._id.toString(),
      actorName: user.name,
      tenantId: tenant.tenantId,
      eventType: 'TENANT_REGISTERED',
      severity: 'info',
      description: `New tenant "${tenant.name}" (${tenant.tenantId}) registered by ${user.email}.`,
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: user.toSafeJSON(),
      tenant,
    });
  })
);

// POST /api/auth/login
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword) {
      return res.status(400).json({ error: 'Email and password are required.', code: 'VALIDATION_ERROR' });
    }

    const user = await User.findOne({ email: cleanEmail }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
    }

    const match = await bcrypt.compare(cleanPassword, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const tenant = user.tenantId ? await Tenant.findOne({ tenantId: user.tenantId }) : null;
    const token = signToken(user);

    return res.json({
      token,
      user: user.toSafeJSON(),
      tenant,
    });
  })
);

// GET /api/auth/me
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.', code: 'NOT_FOUND' });
    }
    const tenant = user.tenantId ? await Tenant.findOne({ tenantId: user.tenantId }) : null;
    return res.json({
      user: user.toSafeJSON(),
      tenant,
    });
  })
);

export default router;
