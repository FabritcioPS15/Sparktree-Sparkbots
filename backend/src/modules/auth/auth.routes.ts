import express from 'express';
import { supabase } from '../../core/config/supabase';
import { auditLogService } from '../audit/auditLogService';
import { authenticateToken, fetchUser } from '../../core/middleware/auth';
import { getRolePermissions, normalizeRole } from '../../access/catalog';
import { clearMembershipCache, getUserMemberships, isMissingRelation, organizationExists, selectMembership } from '../../access/membership';
import { clearSessionCookie, setSessionCookie } from './session';
import { organizationService, slugify } from '../onboarding/organization.service';
import { authRateLimit } from '../../security/middleware/security.middleware';

import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const router = express.Router();

const toPublicUser = (user: any) => {
  const { password_hash, reset_token, reset_token_expiry, ...publicUser } = user;
  return {
    ...publicUser,
    full_name: user.full_name || user.name || null,
  };
};

const sessionPayload = (user: any, organizationId: string, primaryOrganizationId: string | null = user.organization_id) => ({
  user: toPublicUser(user),
  organizationId,
  primaryOrganizationId,
  access: {
    role: normalizeRole(user.role),
    permissions: getRolePermissions(user.role),
  },
});

const sendAuthResponse = (res: express.Response, user: any, organizationId: string | null, primaryOrganizationId: string | null = user.organization_id) => {
  if (!organizationId) {
    return res.status(403).json({ error: 'La cuenta no tiene una organización asignada' });
  }
  setSessionCookie(res, user.id);
  return res.json(sessionPayload(user, organizationId, primaryOrganizationId));
};

const getSelectedOrganizationId = async (req: express.Request) => {
  if (typeof req.headers['x-organization-id'] === 'string') return req.headers['x-organization-id'];
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const branding = await organizationService.getPublicBranding(Array.isArray(host) ? host[0] : host);
    return branding?.id;
  } catch (error: any) {
    if (!/schema cache|column .* does not exist|does not exist/i.test(error?.message || '')) throw error;
    return undefined;
  }
};

// POST /api/auth/login
router.post('/login', authRateLimit, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const { data: user, error } = await supabase
      .from('users')
      .select('*, organizations(name)')
      .eq('email', email)
      .single();

    if (error || !user || !user.password_hash) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const selectedOrganizationId = await getSelectedOrganizationId(req);
    const memberships = await getUserMemberships(user);
    let organizationId: string | null = null;
    let activeRole = user.role;

    if (normalizeRole(user.role) === 'super_admin') {
      organizationId = selectedOrganizationId || memberships[0]?.organizationId || user.organization_id;
      if (!organizationId || !(await organizationExists(organizationId))) {
        return res.status(organizationId ? 404 : 403).json({ error: organizationId ? 'Organización no encontrada' : 'Selecciona una organización' });
      }
      activeRole = 'super_admin';
    } else {
      const membership = selectMembership(memberships, selectedOrganizationId);
      if (!membership) {
        return res.status(403).json({ error: selectedOrganizationId ? 'No tienes acceso a esta organización' : 'No tienes una organización activa' });
      }
      organizationId = membership.organizationId;
      activeRole = membership.role;
    }

    const sessionUser = { ...user, organization_id: organizationId, role: activeRole };
    const response = sendAuthResponse(res, sessionUser, organizationId, user.organization_id);

    auditLogService.log({
      organizationId,
      userId: user.id,
      userEmail: user.email,
      action: 'LOGIN',
      resourceType: 'auth',
      details: `Inicio de sesión de ${user.email}`,
      metadata: normalizeRole(user.role) === 'super_admin' && user.organization_id !== organizationId
        ? { accessMode: 'super_admin_cross_store' }
        : {},
      ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'localhost'
    });
    return response;
  } catch (error: any) {
    console.error('[Auth Login] Error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/register
router.post('/register', authRateLimit, async (req, res) => {
  try {
    const { email, password, name, organizationName, organizationSlug, planId, trialDays } = req.body || {};
    if (!email || !password || !name || !organizationName) {
      return res.status(400).json({ error: 'Email, contraseña, nombre y organización son requeridos' });
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Email inválido' });
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'La contraseña debe tener entre 8 y 128 caracteres' });
    }
    if (typeof name !== 'string' || name.trim().length < 2 || name.length > 120 || typeof organizationName !== 'string' || organizationName.trim().length < 2 || organizationName.length > 120) {
      return res.status(400).json({ error: 'Nombre inválido' });
    }

    const slug = slugify(organizationSlug || organizationName);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 63) {
      return res.status(400).json({ error: 'La dirección de la tienda no es válida' });
    }
    if (typeof trialDays !== 'undefined' && (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 14)) {
      return res.status(400).json({ error: 'El período de prueba no es válido' });
    }
    if (planId !== undefined && (typeof planId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(planId))) {
      return res.status(400).json({ error: 'Plan inválido' });
    }
    const password_hash = await bcrypt.hash(password, 10);
    const provisioned = await organizationService.provision({
      name: organizationName.trim(),
      slug,
      ownerName: name.trim(),
      ownerEmail: email.trim(),
      passwordHash: password_hash,
      planId,
      trialDays,
    });

    const { data: user, error: userError } = await supabase
      .from('users')
      .select('id, email, full_name, name, role, organization_id, avatar_url, created_at')
      .eq('id', provisioned.userId)
      .single();
    if (userError || !user) return res.status(500).json({ error: 'No se pudo completar el registro' });

    auditLogService.log({
      organizationId: provisioned.organizationId,
      userId: user.id,
      userEmail: user.email,
      action: 'REGISTER',
      resourceType: 'auth',
      details: `Alta de tienda ${organizationName}`,
      ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'localhost',
    });
    res.status(201);
    return sendAuthResponse(res, { ...user, role: 'admin' }, provisioned.organizationId);
  } catch (error: any) {
    if (error?.code === 'PGRST202') return res.status(503).json({ error: 'La migración de onboarding aún no está aplicada' });
    if (error?.code === '23505') return res.status(409).json({ error: 'Ya existe una tienda o usuario con estos datos' });
    if (/plan no encontrado|slug inválido|email inválido|período de prueba inválido/i.test(error?.message || '')) {
      return res.status(400).json({ error: error.message });
    }
    console.error('[Auth Register] Error:', error);
    return res.status(500).json({ error: 'No se pudo crear la tienda' });
  }
});

// POST /api/auth/recover-password
router.post('/recover-password', authRateLimit, async (req, res) => {
  console.log('[Auth Route] Password recovery attempt for email:', req.body?.email);
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    // Find user by email
    const { data: user, error } = await supabase
      .from('users')
      .select('id, email, name')
      .eq('email', email)
      .single();

    if (error || !user) {
      // Don't reveal if email exists for security
      return res.json({ message: 'If the email exists, a recovery link will be sent' });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hour from now

    // Store reset token in user record
    const { error: updateError } = await supabase
      .from('users')
      .update({
        reset_token: resetToken,
        reset_token_expiry: resetTokenExpiry.toISOString()
      })
      .eq('id', user.id);

    if (updateError) {
      console.error('[Auth Recover] Error storing reset token:', updateError);
      return res.status(500).json({ error: 'Failed to process recovery request' });
    }

    res.json({ 
      message: 'If the email exists, a recovery link will be sent',
      devToken: process.env.NODE_ENV === 'development' ? resetToken : undefined
    });
  } catch (error: any) {
    console.error('[Auth Recover] Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', authRateLimit, async (req, res) => {
  console.log('[Auth Route] Password reset attempt');
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }

    // Find user with valid reset token
    const { data: user, error } = await supabase
      .from('users')
      .select('id, email, reset_token_expiry')
      .eq('reset_token', token)
      .single();

    if (error || !user) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    // Check if token is expired
    if (new Date(user.reset_token_expiry) < new Date()) {
      return res.status(400).json({ error: 'Reset token has expired' });
    }

    // Hash new password
    const password_hash = await bcrypt.hash(newPassword, 10);

    // Update password and clear reset token
    const { error: updateError } = await supabase
      .from('users')
      .update({
        password_hash,
        reset_token: null,
        reset_token_expiry: null
      })
      .eq('id', user.id);

    if (updateError) {
      console.error('[Auth Reset] Error updating password:', updateError);
      return res.status(500).json({ error: 'Failed to reset password' });
    }

    res.json({ message: 'Password reset successfully' });
  } catch (error: any) {
    console.error('[Auth Reset] Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/admin-login (Single-click admin login for local development)
router.post('/admin-login', authRateLimit, async (req, res) => {
  console.log('[Auth Route] Admin login attempt (single-click)');
  try {
    // Check if this is a development environment
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'Admin quick login is only available in development' });
    }

    // Look for or create a local admin user
    const adminEmail = 'admin@localhost';
    
    let { data: adminUser, error } = await supabase
      .from('users')
      .select('*, organizations(name)')
      .eq('email', adminEmail)
      .single();

    if (error || !adminUser) {
      // Create admin user if it doesn't exist
      const password_hash = await bcrypt.hash('admin123', 10);
      
      // Create organization for admin
      const { data: org, error: orgError } = await supabase
        .from('organizations')
        .insert({ name: 'Local Development' })
        .select('id')
        .single();

      const organizationId = orgError ? null : org?.id;

      const { data: newUser, error: createError } = await supabase
        .from('users')
        .insert({
          email: adminEmail,
          password_hash,
          name: 'Local Admin',
          organization_id: organizationId,
          role: 'admin'
        })
        .select('*, organizations(name)')
        .single();

      if (createError) {
        console.error('[Auth Admin Login] Error creating admin user:', createError);
        return res.status(500).json({ error: 'Failed to create admin user' });
      }

      adminUser = newUser;
    }

    return sendAuthResponse(res, adminUser, adminUser.organization_id);
  } catch (error: any) {
    console.error('[Auth Admin Login] Error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/dev-login (Acceso sin contraseña — solo desarrollo)
// Busca o crea un usuario por email y le da sesión sin validar password.
// Acepta { email?, role? } para "entrar como" distintos usuarios.
router.post('/dev-login', authRateLimit, async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'Dev login is only available in development' });
    }

    const email = typeof req.body?.email === 'string' && req.body.email.includes('@')
      ? req.body.email.trim().toLowerCase()
      : 'dev@sparktree.local';
    const requestedRole = req.body?.role ? normalizeRole(req.body.role) : 'admin';
    const isIndividualDemo = email === 'persona@demo.local';
    const devOrganizationName = isIndividualDemo ? 'Demo · Ana Cosmetóloga' : 'Sparktree Dev';

    // Organización de desarrollo (find-or-create)
    let { data: devOrg, error: devOrgError } = await supabase
      .from('organizations')
      .select('id')
      .eq('name', devOrganizationName)
      .maybeSingle();
    if (devOrgError) {
      console.error('[Auth DevLogin] Error fetching dev organization:', devOrgError);
      return res.status(500).json({ error: 'Failed to load dev organization' });
    }
    if (!devOrg) {
      const { data: newOrg, error: orgError } = await supabase
        .from('organizations')
        .insert({ name: devOrganizationName, plan: 'pro' })
        .select('id')
        .single();
      if (orgError || !newOrg) {
        console.error('[Auth DevLogin] Error creating dev organization:', orgError);
        return res.status(500).json({ error: 'Failed to create dev organization' });
      }
      devOrg = newOrg;
    }
    const devOrgId = devOrg.id;

    // Usuario: find-or-create
    let { data: user, error: userError } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .maybeSingle();
    if (userError) {
      console.error('[Auth DevLogin] Error fetching user:', userError);
      return res.status(500).json({ error: 'Failed to load user' });
    }

    if (!user) {
      const password_hash = await bcrypt.hash(crypto.randomUUID(), 10);
      const { data: newUser, error: createError } = await supabase
        .from('users')
        .insert({
          email,
          password_hash,
          full_name: isIndividualDemo ? 'Ana Demo' : 'Dev User',
          name: isIndividualDemo ? 'Ana Demo' : 'Dev User',
          organization_id: devOrgId,
          role: requestedRole,
        })
        .select('*')
        .single();
      if (createError || !newUser) {
        console.error('[Auth DevLogin] Error creating user:', createError);
        return res.status(500).json({ error: 'Failed to create dev user' });
      }
      user = newUser;

      // Perfil vertical de ejemplo para enseñar el recorrido de una persona
      // natural. La cuenta sigue siendo utilizable si la migración 024 aún no
      // existe; el perfil se podrá cargar al aplicar esa migración.
      if (isIndividualDemo) {
        const { error: profileError } = await supabase.from('organization_business_profiles').upsert({
          organization_id: devOrgId,
          business_type: 'individual',
          industry: 'beauty',
          description: 'Cosmetóloga independiente que agenda citas, registra los servicios realizados y recuerda a sus clientas cuándo les corresponde su próxima sesión.',
          template_id: 'beauty',
          enabled_modules: ['/conversations', '/clients', '/crm', '/reports', '/calendar', '/reminders', '/campaigns'],
          setup_completed_at: new Date().toISOString(),
        }, { onConflict: 'organization_id' });
        if (profileError && !/schema cache|does not exist|could not find the table/i.test(profileError.message || '')) {
          console.warn('[Auth DevLogin] Could not initialize individual demo profile:', profileError.message);
        }
      }
    }

    // Misma resolución de organización que /login
    const selectedOrganizationId = await getSelectedOrganizationId(req);
    const memberships = await getUserMemberships(user);
    let organizationId: string | null = null;
    let activeRole = user.role;

    if (normalizeRole(user.role) === 'super_admin') {
      organizationId = selectedOrganizationId || memberships[0]?.organizationId || user.organization_id || devOrgId;
      if (!organizationId || !(await organizationExists(organizationId))) {
        return res.status(404).json({ error: 'Organización no encontrada' });
      }
      activeRole = 'super_admin';
    } else {
      const membership = selectMembership(memberships, selectedOrganizationId);
      if (membership) {
        organizationId = membership.organizationId;
        activeRole = membership.role;
      } else if (user.organization_id && (await organizationExists(user.organization_id))) {
        organizationId = user.organization_id;
      } else {
        organizationId = devOrgId;
      }
    }

    if (!organizationId) {
      return res.status(403).json({ error: 'La cuenta no tiene una organización asignada' });
    }

    // Garantiza membership activa para authenticateToken (el CHECK de la
    // tabla no admite 'super_admin', se guarda como 'admin').
    const { error: memberError } = await supabase
      .from('organization_members')
      .upsert(
        {
          organization_id: organizationId,
          user_id: user.id,
          role: activeRole === 'super_admin' ? 'admin' : activeRole,
          status: 'active',
        },
        { onConflict: 'organization_id,user_id' }
      );
    if (memberError && !isMissingRelation(memberError)) {
      console.warn('[Auth DevLogin] membership upsert:', memberError.message);
    }
    clearMembershipCache(user.id);

    const sessionUser = { ...user, organization_id: organizationId, role: activeRole };
    return sendAuthResponse(res, sessionUser, organizationId, user.organization_id);
  } catch (error: any) {
    console.error('[Auth DevLogin] Error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/me', authenticateToken, async (req, res) => {
  if (!req.user || !req.organizationId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const originalUser = await fetchUser(req.userId!);
  return res.json(sessionPayload(req.user, req.organizationId, originalUser?.organization_id || null));
});

router.post('/organizations/select', authenticateToken, async (req, res) => {
  if (!req.user || !req.organizationId) return res.status(401).json({ error: 'Unauthorized' });
  const originalUser = await fetchUser(req.userId!);
  return res.json(sessionPayload(req.user, req.organizationId, originalUser?.organization_id || null));
});

router.get('/organizations', authenticateToken, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  if (normalizeRole(req.user.role) === 'super_admin') {
    const { data, error } = await supabase
      .from('organizations')
      .select('id, name, plan, created_at')
      .order('name', { ascending: true });
    if (error) return res.status(500).json({ error: 'No se pudieron cargar las organizaciones' });
    return res.json(data || []);
  }

  const memberships = await getUserMemberships(req.user);
  const organizations = memberships
    .map((membership) => membership.organization)
    .filter((organization): organization is NonNullable<typeof organization> => Boolean(organization));
  if (organizations.length > 0) return res.json(organizations);

  if (!req.user.organization_id) return res.json([]);
  const { data, error } = await supabase
    .from('organizations')
    .select('id, name, plan, created_at')
    .eq('id', req.user.organization_id)
    .single();
  if (error || !data) return res.json([]);
  return res.json([data]);
});

router.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ success: true });
});

export default router;
