import { supabase } from '../../core/config/supabase';
import { isMissingRelation } from '../../access/membership';

/**
 * H5 — Preferencias de notificación por usuario.
 *
 * - muted_categories: categorías que publish() no entregará in-app a este usuario.
 * - desktop_enabled / sound_enabled / quiet_hours: los aplica el cliente
 *   (NotificationContext) porque dependen del dispositivo del usuario.
 *
 * Si la tabla user_notification_preferences no existe aún (pre-migración 017),
 * se devuelven los defaults y las escrituras son no-op con aviso — mismo patrón
 * de degradación PGRST205 usado en H1.8/H2/H3.
 */

export interface NotificationPreferences {
  mutedCategories: string[];
  desktopEnabled: boolean;
  soundEnabled: boolean;
  quietHours: { start: string; end: string } | null;
}

export interface NotificationPreferencesInput {
  mutedCategories?: string[];
  desktopEnabled?: boolean;
  soundEnabled?: boolean;
  quietHours?: { start: string; end: string } | null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  mutedCategories: [],
  desktopEnabled: true,
  soundEnabled: true,
  quietHours: null,
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validatePreferencesInput(input: NotificationPreferencesInput): string | null {
  if (input.mutedCategories !== undefined) {
    if (!Array.isArray(input.mutedCategories) || input.mutedCategories.length > 50
      || input.mutedCategories.some((c) => typeof c !== 'string' || !c.trim() || c.length > 60)) {
      return 'mutedCategories inválido';
    }
  }
  if (input.desktopEnabled !== undefined && typeof input.desktopEnabled !== 'boolean') {
    return 'desktopEnabled debe ser boolean';
  }
  if (input.soundEnabled !== undefined && typeof input.soundEnabled !== 'boolean') {
    return 'soundEnabled debe ser boolean';
  }
  if (input.quietHours !== undefined && input.quietHours !== null) {
    const q = input.quietHours;
    if (typeof q !== 'object' || !TIME_RE.test(q.start) || !TIME_RE.test(q.end)) {
      return 'quietHours debe tener formato {"start":"HH:MM","end":"HH:MM"}';
    }
  }
  return null;
}

function mapRow(row: any): NotificationPreferences {
  const quiet = row?.quiet_hours;
  return {
    mutedCategories: Array.isArray(row?.muted_categories) ? row.muted_categories : [],
    desktopEnabled: row?.desktop_enabled !== false,
    soundEnabled: row?.sound_enabled !== false,
    quietHours: quiet && TIME_RE.test(quiet.start) && TIME_RE.test(quiet.end)
      ? { start: quiet.start, end: quiet.end }
      : null,
  };
}

export const notificationPreferencesService = {
  async get(organizationId: string, userId: string): Promise<NotificationPreferences> {
    const { data, error } = await supabase
      .from('user_notification_preferences')
      .select('muted_categories, desktop_enabled, sound_enabled, quiet_hours')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (isMissingRelation(error)) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
      throw error;
    }
    return data ? mapRow(data) : { ...DEFAULT_NOTIFICATION_PREFERENCES };
  },

  /**
   * Upsert de preferencias. Merge parcial: solo actualiza los campos enviados.
   * Devuelve null si la tabla no existe (pre-017) para que la ruta responda 501.
   */
  async update(organizationId: string, userId: string, input: NotificationPreferencesInput): Promise<NotificationPreferences | null> {
    const invalid = validatePreferencesInput(input);
    if (invalid) throw Object.assign(new Error(invalid), { statusCode: 400 });

    const current = await this.get(organizationId, userId);
    const next: NotificationPreferences = {
      mutedCategories: input.mutedCategories !== undefined
        ? [...new Set(input.mutedCategories.map((c) => c.trim()).filter(Boolean))]
        : current.mutedCategories,
      desktopEnabled: input.desktopEnabled ?? current.desktopEnabled,
      soundEnabled: input.soundEnabled ?? current.soundEnabled,
      quietHours: input.quietHours !== undefined ? input.quietHours : current.quietHours,
    };

    const { error } = await supabase
      .from('user_notification_preferences')
      .upsert({
        organization_id: organizationId,
        user_id: userId,
        muted_categories: next.mutedCategories,
        desktop_enabled: next.desktopEnabled,
        sound_enabled: next.soundEnabled,
        quiet_hours: next.quietHours,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'organization_id,user_id' });

    if (error) {
      if (isMissingRelation(error)) return null;
      throw error;
    }
    return next;
  },
};
