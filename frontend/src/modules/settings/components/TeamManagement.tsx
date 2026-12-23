import { useEffect, useState } from 'react';
import { Copy, Link2, MailPlus, RefreshCw, Trash2, UserCog, Users } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import { Badge } from '../../../components/ui/Badge';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { Modal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { LIST_HEADER, LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import {
  createOrganizationInvitation,
  getOrganizationInvitations,
  getOrganizationMembers,
  revokeOrganizationInvitation,
  updateOrganizationMemberRole,
} from '../../../services/api';

interface Member {
  id: string;
  user_id?: string;
  full_name?: string | null;
  name?: string | null;
  email: string;
  role: string;
  status?: string;
  avatar_url?: string | null;
}

interface Invitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expires_at: string;
  created_at: string;
}

interface CreatedInvitation {
  id: string;
  email: string;
  role: string;
  invitationPath: string;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  staff: 'Usuario común',
  agent: 'Agente',
};

const ROLE_VARIANTS: Record<string, 'info' | 'success' | 'default'> = {
  admin: 'info',
  staff: 'success',
  agent: 'default',
};

const inputClass = 'w-full px-4 py-3 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 outline-none transition-all text-sm text-slate-900 dark:text-white placeholder:text-slate-400';
const primaryButtonClass = 'flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-[11px] uppercase tracking-widest transition-all bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 hover:shadow-xl hover:shadow-accent-500/20 active:scale-95 disabled:opacity-60 disabled:cursor-default';
const cardClass = 'bg-white dark:bg-dark-card/60 rounded-2xl p-5 md:p-6 shadow-sm border border-gray-100 dark:border-white/5';

export const TeamManagement = ({ organizationId }: { organizationId: string | null }) => {
  const { user, permissions } = useAuth();
  const { addNotification } = useNotifications();
  const canManage = permissions.includes('team.manage');
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('staff');
  const [inviting, setInviting] = useState(false);
  const [createdInvitation, setCreatedInvitation] = useState<CreatedInvitation | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInvitationId, setBusyInvitationId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!organizationId) {
      setLoading(false);
      setError('No se pudo identificar la organización.');
      return;
    }
    setLoading(true);
    setError(null);
    void Promise.all([getOrganizationMembers(), getOrganizationInvitations()])
      .then(([memberData, invitationData]) => {
        if (cancelled) return;
        setMembers(Array.isArray(memberData) ? memberData : []);
        setInvitations(Array.isArray(invitationData) ? invitationData : []);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.response?.data?.error || 'No se pudo cargar el equipo.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [organizationId, refreshKey]);

  const handleInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim() || !canManage) return;
    setInviting(true);
    setError(null);
    try {
      const invitation = await createOrganizationInvitation({ email: email.trim(), role });
      setCreatedInvitation(invitation);
      setEmail('');
      setRefreshKey((value) => value + 1);
    } catch (err: any) {
      const message = err.response?.data?.error || 'No se pudo crear la invitación.';
      setError(message);
      addNotification({ type: 'error', title: 'Error', message });
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (member: Member, nextRole: string) => {
    const memberId = member.user_id || member.id;
    setBusyMemberId(memberId);
    setError(null);
    try {
      await updateOrganizationMemberRole(memberId, nextRole);
      setMembers((current) => current.map((item) => (item.user_id || item.id) === memberId ? { ...item, role: nextRole } : item));
      addNotification({ type: 'success', title: 'Rol actualizado', message: `${member.full_name || member.name || member.email} ahora es ${ROLE_LABELS[nextRole]}.` });
    } catch (err: any) {
      const message = err.response?.data?.error || 'No se pudo actualizar el rol.';
      setError(message);
      addNotification({ type: 'error', title: 'Error', message });
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRevoke = async (invitation: Invitation) => {
    setBusyInvitationId(invitation.id);
    setError(null);
    try {
      await revokeOrganizationInvitation(invitation.id);
      setInvitations((current) => current.map((item) => item.id === invitation.id ? { ...item, status: 'revoked' } : item));
      addNotification({ type: 'success', title: 'Invitación revocada', message: `Se revocó la invitación para ${invitation.email}.` });
    } catch (err: any) {
      const message = err.response?.data?.error || 'No se pudo revocar la invitación.';
      setError(message);
      addNotification({ type: 'error', title: 'Error', message });
    } finally {
      setBusyInvitationId(null);
    }
  };

  const handleResend = async (invitation: Invitation) => {
    setBusyInvitationId(invitation.id);
    setError(null);
    try {
      const created = await createOrganizationInvitation({ email: invitation.email, role: invitation.role });
      setCreatedInvitation(created);
      setRefreshKey((value) => value + 1);
    } catch (err: any) {
      const message = err.response?.data?.error || 'No se pudo generar un nuevo enlace.';
      setError(message);
      addNotification({ type: 'error', title: 'Error', message });
    } finally {
      setBusyInvitationId(null);
    }
  };

  const copyInvitation = async (path: string) => {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
      addNotification({ type: 'success', title: 'Enlace copiado', message: 'Comparte el enlace con la persona invitada.' });
    } catch {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo copiar el enlace.' });
    }
  };

  const pendingInvitations = invitations.filter((invitation) => invitation.status === 'pending');
  const invitationUrl = createdInvitation ? new URL(createdInvitation.invitationPath, window.location.origin).toString() : '';

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-600 dark:bg-red-500/10">
          <span>{error}</span>
          <button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="inline-flex items-center gap-1.5 font-bold"><RefreshCw className="h-3.5 w-3.5" /> Reintentar</button>
        </div>
      )}

      {canManage && (
        <section className={cardClass}>
          <div className="mb-4 flex items-center gap-2">
            <MailPlus className="h-5 w-5 text-accent-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Invitar al equipo</h2>
          </div>
          <form onSubmit={handleInvite} className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_180px_auto] md:items-end">
            <label className="space-y-2">
              <span className={LIST_HEADER}>Correo electrónico</span>
              <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="persona@empresa.com" className={inputClass} />
            </label>
            <label className="space-y-2">
              <span className={LIST_HEADER}>Rol</span>
              <Dropdown value={role} onChange={setRole} options={[
                { value: 'admin', label: 'Administrador' },
                { value: 'staff', label: 'Usuario común' },
                { value: 'agent', label: 'Agente' },
              ]} />
            </label>
            <button type="submit" disabled={inviting || !email.trim()} className={primaryButtonClass}>
              {inviting ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <MailPlus className="h-4 w-4" />}
              {inviting ? 'Creando...' : 'Invitar'}
            </button>
          </form>
          <p className={`${LIST_SECONDARY} mt-3`}>El enlace de aceptación se mostrará una sola vez y vencerá en 7 días.</p>
        </section>
      )}

      <section className={cardClass}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Miembros de la tienda</h2>
            <p className={`${LIST_SECONDARY} mt-0.5`}>Usuarios con acceso activo a esta organización.</p>
          </div>
          <button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:hover:text-white">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualizar
          </button>
        </div>

        {loading ? (
          <p className={`${LIST_SECONDARY} py-8 text-center`}>Cargando miembros...</p>
        ) : members.length === 0 ? (
          <div className="py-8 text-center"><Users className="mx-auto mb-3 h-8 w-8 text-slate-300" /><p className={LIST_SECONDARY}>No hay miembros en esta tienda.</p></div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {members.map((member) => {
              const memberId = member.user_id || member.id;
              const displayName = member.full_name || member.name || 'Sin nombre';
              const isCurrentUser = memberId === user?.id;
              return (
                <li key={memberId} className="flex items-center gap-3 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-500/10 text-xs font-black text-accent-500">{displayName.charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className={`${LIST_PRIMARY} truncate`}>{displayName}</p>
                    <p className={`${LIST_SECONDARY} truncate`}>{member.email}</p>
                  </div>
                  <Badge variant={ROLE_VARIANTS[member.role] || 'default'} size="xs">{ROLE_LABELS[member.role] || member.role}</Badge>
                  {member.status && member.status !== 'active' && <Badge variant="default" size="xs">{member.status}</Badge>}
                  {canManage && !isCurrentUser && member.status !== 'inactive' && (
                    <KebabMenu actions={Object.keys(ROLE_LABELS).filter((nextRole) => nextRole !== member.role).map((nextRole) => ({
                      label: `Hacer ${ROLE_LABELS[nextRole]}`,
                      icon: <UserCog className="h-3.5 w-3.5" />,
                      disabled: Boolean(busyMemberId),
                      onClick: () => void handleRoleChange(member, nextRole),
                    }))} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={cardClass}>
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Invitaciones</h2>
          <p className={`${LIST_SECONDARY} mt-0.5`}>Pendientes e invitaciones revocadas de esta tienda.</p>
        </div>
        {pendingInvitations.length === 0 && invitations.length === 0 ? (
          <p className={`${LIST_SECONDARY} py-6 text-center`}>No hay invitaciones registradas.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="flex items-center gap-3 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-slate-800"><MailPlus className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className={`${LIST_PRIMARY} truncate`}>{invitation.email}</p>
                  <p className={`${LIST_SECONDARY} truncate`}>{ROLE_LABELS[invitation.role] || invitation.role} · Vence {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(new Date(invitation.expires_at))}</p>
                </div>
                <Badge variant={invitation.status === 'pending' ? 'warning' : invitation.status === 'accepted' ? 'success' : 'default'} size="xs">
                  {invitation.status === 'pending' ? 'Pendiente' : invitation.status === 'accepted' ? 'Aceptada' : 'Revocada'}
                </Badge>
                {canManage && invitation.status === 'pending' && (
                  <KebabMenu actions={[
                    { label: 'Generar nuevo enlace', icon: <Link2 className="h-3.5 w-3.5" />, disabled: Boolean(busyInvitationId), onClick: () => void handleResend(invitation) },
                    { label: 'Revocar', icon: <Trash2 className="h-3.5 w-3.5" />, variant: 'danger', disabled: Boolean(busyInvitationId), onClick: () => void handleRevoke(invitation) },
                  ]} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={Boolean(createdInvitation)}
        onClose={() => setCreatedInvitation(null)}
        title="Invitación creada"
        subtitle="Comparte este enlace con la persona invitada."
        icon={<Link2 className="h-5 w-5 text-accent-500" />}
        size="md"
        footer={<button type="button" onClick={() => setCreatedInvitation(null)} className={primaryButtonClass}>Listo</button>}
      >
        {createdInvitation && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">La invitación para <strong>{createdInvitation.email}</strong> como <strong>{ROLE_LABELS[createdInvitation.role]}</strong> está lista.</p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs break-all text-slate-600 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300">{invitationUrl}</div>
            <button type="button" onClick={() => void copyInvitation(createdInvitation.invitationPath)} className={primaryButtonClass}><Copy className="h-4 w-4" /> Copiar enlace</button>
            <p className="text-xs text-slate-400">Por seguridad, el enlace no volverá a mostrarse después de cerrar esta ventana.</p>
          </div>
        )}
      </Modal>
    </div>
  );
};
