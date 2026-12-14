import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';

export interface OrgAnnouncement {
  id: string;
  organizationId: string;
  title: string | null;
  message: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  showPopup: boolean;
  createdBy: string | null;
  createdAt: string;
}

function mapAnnouncement(row: any): OrgAnnouncement {
  return {
    id: row.id,
    organizationId: row.organization_id,
    title: row.title || null,
    message: row.message || '',
    imageUrl: row.image_url || null,
    ctaLabel: row.cta_label || null,
    ctaUrl: row.cta_url || null,
    showPopup: Boolean(row.show_popup),
    createdBy: row.created_by || null,
    createdAt: row.created_at,
  };
}

export const announcementsService = {
  /**
   * Último anuncio con show_popup para la org del usuario autenticado.
   * Devuelve null si no hay tabla (pre-021), no hay anuncios popup, o el
   * usuario ya lo marcó como visto.
   */
  async getCurrent(organizationId: string, userId: string): Promise<{ announcement: OrgAnnouncement; viewed: boolean } | null> {
    const { data: row, error } = await supabase
      .from('org_announcements')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('show_popup', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      if (isMissingRelation(error)) return null;
      throw error;
    }
    if (!row) return null;

    const { data: view, error: viewError } = await supabase
      .from('org_announcement_views')
      .select('announcement_id')
      .eq('announcement_id', row.id)
      .eq('user_id', userId)
      .maybeSingle();

    if (viewError && !isMissingRelation(viewError)) throw viewError;
    return { announcement: mapAnnouncement(row), viewed: Boolean(view) };
  },

  /** Marca el anuncio como visto por el usuario (idempotente). */
  async markViewed(organizationId: string, announcementId: string, userId: string): Promise<boolean> {
    const { data: row, error } = await supabase
      .from('org_announcements')
      .select('id')
      .eq('id', announcementId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (error) throw error;
    if (!row) return false;

    const { error: insertError } = await supabase
      .from('org_announcement_views')
      .upsert(
        { announcement_id: announcementId, user_id: userId, viewed_at: new Date().toISOString() },
        { onConflict: 'announcement_id,user_id' },
      );
    if (insertError) throw insertError;
    return true;
  },
};
