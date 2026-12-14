import bcrypt from 'bcryptjs';
import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';
import { notificationService } from '../notifications/notification.service';

export const adminService = {
  // --- ORGANIZATIONS ---
  async getOrganizations() {
    const { data: orgs, error } = await supabase
      .from('organizations')
      .select(`
        *,
        user_count:users(count)
      `)
      .order('created_at', { ascending: false });

    if (error) throw error;
    
    return (orgs || []).map(org => ({
      ...org,
      userCount: org.user_count?.[0]?.count || 0
    }));
  },

  async createOrganization(name: string, plan: string = 'free') {
    const { data: org, error } = await supabase
      .from('organizations')
      .insert({ name, plan })
      .select()
      .single();

    if (error) throw error;
    return org;
  },

  async updateOrganization(id: string, name?: string, plan?: string) {
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (plan !== undefined) updateData.plan = plan;

    const { data: org, error } = await supabase
      .from('organizations')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return org;
  },

  async updateOrganizationPayment(id: string, paymentStatus: string) {
    const { data: org, error } = await supabase
      .from('organizations')
      .update({ payment_status: paymentStatus })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return org;
  },

  async updateOrganizationNotification(
    id: string,
    notification: string | null,
    showPopup: boolean,
    actorUserId?: string | null,
    rich?: { title?: string | null; imageUrl?: string | null; ctaLabel?: string | null; ctaUrl?: string | null },
  ) {
    const { data: org, error } = await supabase
      .from('organizations')
      .update({
        admin_notification: notification,
        show_overdue_popup: showPopup,
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    // Entrega real: crea el anuncio enriquecido (popup con imagen/CTA, visto
    // por usuario vía org_announcement_views) y publica la notificación in-app
    // a todos los usuarios de la organización.
    const message = (notification || '').trim();
    const title = (rich?.title || '').trim() || null;
    const imageUrl = (rich?.imageUrl || '').trim() || null;
    const ctaLabel = (rich?.ctaLabel || '').trim() || null;
    const ctaUrl = (rich?.ctaUrl || '').trim() || null;
    let announcementId: string | null = null;

    if (message) {
      const { data: announcement, error: annError } = await supabase
        .from('org_announcements')
        .insert({
          organization_id: id,
          title,
          message,
          image_url: imageUrl,
          cta_label: ctaLabel,
          cta_url: ctaUrl,
          show_popup: Boolean(showPopup),
          created_by: actorUserId || null,
        })
        .select('id')
        .single();

      if (annError) {
        // Pre-021 la tabla no existe: el aviso igual se publica in-app.
        if (!isMissingRelation(annError)) {
          console.error('[Admin] No se pudo crear el anuncio:', annError);
        }
      } else {
        announcementId = announcement?.id || null;
      }

      try {
        await notificationService.publish(id, actorUserId || 'system', {
          category: 'system',
          severity: 'warning',
          scope: 'organization',
          title: title || 'Aviso del equipo SparkBots',
          message,
          dedupeKey: announcementId ? `announcement:${announcementId}` : undefined,
        });
      } catch (notifyError) {
        // La notificación no debe impedir guardar el aviso en la organización.
        console.error('[Admin] No se pudo publicar la notificación a la organización:', notifyError);
      }
    }

    return org;
  },

  async getOrganizationNotifications() {
    const { data: orgs, error } = await supabase
      .from('organizations')
      .select('id, name, admin_notification, show_overdue_popup, payment_status, plan')
      .not('admin_notification', 'is', null)
      .order('updated_at', { ascending: false });

    if (error) throw error;
    return orgs || [];
  },

  async deleteOrganization(id: string) {
    const { error } = await supabase
      .from('organizations')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  },

  // --- USERS ---
  async getUsers() {
    const { data: users, error } = await supabase
      .from('users')
      .select('*, organizations(name)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return users;
  },

  async createUser(userData: {
    email: string;
    full_name: string;
    role: string;
    organization_id: string | null;
    password?: string;
  }) {
    const { email, full_name, role, organization_id, password } = userData;
    const password_hash = password ? await bcrypt.hash(password, 10) : null;

    const { data: user, error } = await supabase
      .from('users')
      .insert({
        email,
        full_name,
        role: role || 'agent',
        organization_id: organization_id === '' ? null : organization_id,
        password_hash,
        whatsapp_connections_limit: 3,
        active_whatsapp_connections: 0
      })
      .select()
      .single();

    if (error) throw error;

    const organizationId = organization_id === '' ? null : organization_id;
    if (organizationId) {
      const membershipRole = ['admin', 'empresa', 'super_admin'].includes(role || '') ? 'admin' : role === 'staff' ? 'staff' : 'agent';
      const { error: membershipError } = await supabase
        .from('organization_members')
        .upsert({ organization_id: organizationId, user_id: user.id, role: membershipRole, status: 'active' }, { onConflict: 'organization_id,user_id' });
      if (membershipError) {
        if (!isMissingRelation(membershipError)) {
          await supabase.from('users').delete().eq('id', user.id);
          throw membershipError;
        }
      }
    }
    return user;
  },

  async updateUser(id: string, userData: {
    full_name?: string;
    role?: string;
    organization_id?: string | null;
    password?: string;
  }) {
    const { full_name, role, organization_id, password } = userData;
    const updateData: any = { full_name, role };
    if (organization_id !== undefined) {
      updateData.organization_id = organization_id === '' ? null : organization_id;
    }
    if (password) updateData.password_hash = await bcrypt.hash(password, 10);

    const { data: user, error } = await supabase
      .from('users')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    const organizationId = organization_id === '' ? null : organization_id;
    if (organizationId) {
      const membershipRole = ['admin', 'empresa', 'super_admin'].includes(role || '') ? 'admin' : role === 'staff' ? 'staff' : 'agent';
      const { error: membershipError } = await supabase
        .from('organization_members')
        .upsert({ organization_id: organizationId, user_id: user.id, role: membershipRole, status: 'active' }, { onConflict: 'organization_id,user_id' });
      if (membershipError && !isMissingRelation(membershipError)) throw membershipError;
    }
    return user;
  },

  async deleteUser(id: string) {
    const { error } = await supabase
      .from('users')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return { success: true };
  }
};
