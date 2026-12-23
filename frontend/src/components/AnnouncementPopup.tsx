import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Megaphone, ExternalLink } from 'lucide-react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { useAuth } from '../contexts/AuthContext';
import { getCurrentAnnouncement, markAnnouncementViewed } from '../services/domains/announcements';
import { queryKeys } from '../services/queryKeys';

/**
 * Popup de anuncios del equipo SparkBots (superadmin → empresa).
 * Muestra el último anuncio con show_popup una sola vez por usuario
 * (el "visto" se persiste en backend por usuario, multi-dispositivo).
 */
export const AnnouncementPopup = () => {
  const { organizationId } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);

  const query = useQuery({
    queryKey: queryKeys.announcements.current(organizationId || ''),
    queryFn: getCurrentAnnouncement,
    enabled: Boolean(organizationId),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    retry: false,
  });

  const viewMutation = useMutation({
    mutationFn: (id: string) => markAnnouncementViewed(id),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.announcements.current(organizationId || '') });
    },
  });

  const announcement = query.data?.announcement;
  const alreadyViewed = query.data?.viewed;
  const [readyId, setReadyId] = useState<string>();
  const pendingId = !alreadyViewed && !dismissed ? announcement?.id : undefined;
  useEffect(() => {
    if (!pendingId) return;
    let timer: number;
    const showWhenIdle = () => {
      if (document.hidden || document.querySelector('[aria-modal="true"]') ||
          document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')) {
        timer = window.setTimeout(showWhenIdle, 1500);
      } else setReadyId(pendingId);
    };
    showWhenIdle();
    return () => window.clearTimeout(timer);
  }, [pendingId]);
  const open = Boolean(pendingId && pendingId === readyId);

  const dismiss = () => {
    setDismissed(true);
    if (announcement) viewMutation.mutate(announcement.id);
  };

  const handleCta = () => {
    if (!announcement?.ctaUrl) return;
    const url = announcement.ctaUrl;
    if (/^https?:\/\//i.test(url)) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      navigate(url);
    }
    dismiss();
  };

  return (
    <Modal
      open={open}
      onClose={dismiss}
      title={announcement?.title || 'Aviso importante'}
      subtitle="Mensaje del equipo SparkBots"
      icon={
        <div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center">
          <Megaphone className="w-5 h-5 text-accent-600" />
        </div>
      }
      size="md"
      footer={
        <div className="flex gap-2 w-full">
          {announcement?.ctaUrl && announcement.ctaLabel && (
            <Button variant="primary" size="sm" leftIcon={<ExternalLink className="w-4 h-4" />} onClick={handleCta} className="flex-1">
              {announcement.ctaLabel}
            </Button>
          )}
          <Button variant={announcement?.ctaUrl ? 'outline' : 'primary'} size="sm" onClick={dismiss} className="flex-1">
            Entendido
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {announcement?.imageUrl && (
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/50">
            <img src={announcement.imageUrl} alt={announcement.title || 'Anuncio'} className="w-full max-h-64 object-cover" />
          </div>
        )}
        <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
          {announcement?.message}
        </p>
      </div>
    </Modal>
  );
};
