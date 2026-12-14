import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { supabase } from '../../core/config/supabase';
import { getRolePermissions, normalizeRole } from '../../access/catalog';
import { setSessionCookie } from '../auth/session';
import { clearMembershipCache } from '../../access/membership';
import { organizationService } from './organization.service';
import { normalizePlanLimits, normalizePlanType } from '../../billing/plan.catalog';
import { sendQuotaError } from '../../billing/quota';

const router = Router();

router.get('/organizations/public', async (req: Request, res: Response) => {
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    res.json({ organization: await organizationService.getPublicBranding(Array.isArray(host) ? host[0] : host) });
  } catch (error) {
    console.error('Error loading public branding:', error);
    res.status(500).json({ error: 'No se pudo cargar la marca de la tienda' });
  }
});

router.get('/plans', async (_req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('plans')
      .select('id, name, type, price, currency, cycle, features, limits, is_active')
      .eq('is_active', true)
      .order('price', { ascending: true });
    if (error) throw error;
    res.json((data || []).map((plan) => {
      const type = normalizePlanType(plan.type);
      return {
        id: plan.id,
        name: plan.name,
        type,
        price: Number(plan.price) || 0,
        currency: 'PEN', // el sistema opera solo en soles
        interval: plan.cycle || 'monthly',
        features: Array.isArray(plan.features) ? plan.features : [],
        limits: normalizePlanLimits(type, plan.limits),
      };
    }));
  } catch (error) {
    console.error('Error loading public plans:', error);
    res.status(500).json({ error: 'No se pudieron cargar los planes' });
  }
});

router.get('/invitation/:token', async (req: Request, res: Response) => {
  try {
    const token = String(req.params.token);
    if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(404).json({ error: 'Invitación no encontrada' });
    const invitation = await organizationService.previewInvitation(token);
    if (!invitation) return res.status(404).json({ error: 'Invitación inválida o expirada' });
    res.json(invitation);
  } catch (error) {
    console.error('Error previewing invitation:', error);
    res.status(500).json({ error: 'No se pudo cargar la invitación' });
  }
});

router.post('/accept-invitation', async (req: Request, res: Response) => {
  try {
    const { token, fullName, password } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token) || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return res.status(400).json({ error: 'Datos de invitación inválidos' });
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'La contraseña debe tener entre 8 y 128 caracteres' });
    }

    const invitation = await organizationService.previewInvitation(token);
    if (!invitation) return res.status(404).json({ error: 'Invitación inválida o expirada' });
    const { data: existingUser, error: userLookupError } = await supabase
      .from('users')
      .select('id, password_hash')
      .eq('email', invitation.email.toLowerCase())
      .maybeSingle();
    if (userLookupError) throw userLookupError;
    if (existingUser?.password_hash && !(await bcrypt.compare(password, existingUser.password_hash))) {
      return res.status(401).json({ error: 'La contraseña no corresponde a tu cuenta' });
    }

    const result = await organizationService.acceptInvitation(token, fullName.trim(), await bcrypt.hash(password, 10));
    const { data: user, error: userError } = await supabase
      .from('users')
      .select('id, email, full_name, name, role, organization_id, avatar_url, created_at')
      .eq('id', result.userId)
      .single();
    if (userError || !user) return res.status(500).json({ error: 'No se pudo iniciar sesión' });

    const { data: membership } = await supabase
      .from('organization_members')
      .select('role')
      .eq('organization_id', result.organizationId)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .single();
    const role = membership?.role || user.role;
    clearMembershipCache(user.id);
    setSessionCookie(res, user.id);
    res.json({
      user: { ...user, full_name: user.full_name || user.name || null, role, organization_id: result.organizationId },
      organizationId: result.organizationId,
      primaryOrganizationId: user.organization_id,
      access: { role: normalizeRole(role), permissions: getRolePermissions(role) },
    });
  } catch (error: any) {
    if (sendQuotaError(res, error)) return;
    if (error?.code === 'PGRST202') return res.status(503).json({ error: 'La migración de invitaciones aún no está aplicada' });
    if (/invitación inválida|expirada/i.test(error?.message || '')) return res.status(400).json({ error: 'Invitación inválida o expirada' });
    console.error('Error accepting invitation:', error);
    res.status(500).json({ error: 'No se pudo aceptar la invitación' });
  }
});

export default router;
