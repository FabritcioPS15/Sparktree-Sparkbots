import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Mail, Building, Crown, Clock, User, Lock, Info, Trash2, Settings as SettingsIcon, ListFilter, ShieldCheck, UserCog, Headphones } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { ResponsiveList } from '../../../components/ui/ResponsiveList';
import { Modal } from '../../../components/ui/Modal';
import { Dropdown } from '../../../components/ui/Dropdown';
import { Badge } from '../../../components/ui/Badge';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { TableCard } from '../../../components/ui/TableCard';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useNotifications } from '../../../contexts/NotificationContext';
import { adminService } from '../../../services/adminService';
import { SearchBar } from '../../../components/ui/SearchBar';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { LIST_PRIMARY, LIST_SECONDARY } from '../../../components/ui/listStyles';
import { KebabMenu } from '../../../components/ui/KebabMenu';
import { SystemUser, Organization, CreateUserDTO, UserRole } from '../../../types/admin';
import { tenantKey } from '../../../services/queryKeys';
import { useAuth } from '../../../contexts/AuthContext';

const staffKey = (orgId: string | null | undefined) => tenantKey(orgId, 'admin', 'staff-overview');

export const StaffManagement = () => {
  const queryClient = useQueryClient();
  const { organizationId } = useAuth();
  const staffQuery = useQuery({
    queryKey: staffKey(organizationId),
    queryFn: async () => {
      const [uRes, oRes] = await Promise.all([
        adminService.getUsers(),
        adminService.getOrganizations()
      ]);
      return {
        users: Array.isArray(uRes) ? uRes : [],
        orgs: Array.isArray(oRes) ? oRes : [],
      };
    },
  });
  const users = staffQuery.data?.users || [];
  const orgs = staffQuery.data?.orgs || [];
  const loading = staffQuery.isLoading;
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [showRolesInfo, setShowRolesInfo] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const itemsPerPage = 10;
  const [newUser, setNewUser] = useState<CreateUserDTO>({
    email: '',
    full_name: '',
    role: 'staff',
    organization_id: '',
    password: ''
  });
  const { addNotification } = useNotifications();

  const getUserUsageTime = (user: SystemUser) => {
    if (!user.created_at) return { hours: 0, days: 0 };
    const createdDate = new Date(user.created_at);
    const now = new Date();
    const hoursDiff = Math.floor((now.getTime() - createdDate.getTime()) / (1000 * 60 * 60));
    const daysDiff = Math.floor(hoursDiff / 8);
    return { hours: hoursDiff, days: daysDiff };
  };

  const getOrganizationName = (orgId: string | null) => {
    if (!orgId) return 'Global';
    const org = orgs.find(o => o.id === orgId);
    return org?.name || 'Sin organización';
  };

  useEffect(() => {
    if (orgs.length > 0) {
      setNewUser(prev => prev.organization_id ? prev : { ...prev, organization_id: orgs[0].id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgs]);

  const refreshStaff = () =>
    queryClient.invalidateQueries({ queryKey: staffKey(organizationId) });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminService.createUser(newUser);
      addNotification({ type: 'success', title: 'Usuario creado', message: `"${newUser.full_name}" fue agregado al equipo.` });
      setIsModalOpen(false);
      setNewUser({ ...newUser, email: '', full_name: '', password: '' });
      refreshStaff();
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo crear el usuario.' });
      console.error('Error creating user:', err);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      await adminService.updateUser(editingUser.id, {
        full_name: editingUser.full_name || undefined,
        role: editingUser.role,
        organization_id: editingUser.organization_id,
        password: editingUser.newPassword || undefined
      });
      addNotification({ type: 'success', title: 'Usuario actualizado', message: `"${editingUser.full_name}" fue actualizado correctamente.` });
      setEditingUser(null);
      refreshStaff();
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo actualizar el usuario.' });
      console.error('Error updating user:', err);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      await adminService.deleteUser(deleteTarget);
      addNotification({ type: 'success', title: 'Usuario eliminado', message: 'El usuario fue eliminado del sistema.' });
      refreshStaff();
    } catch (err) {
      addNotification({ type: 'error', title: 'Error', message: 'No se pudo eliminar el usuario.' });
      console.error('Error deleting user:', err);
    } finally {
      setDeleteTarget(null);
    }
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const filteredUsers = (users || []).filter(user => {
    const matchesSearch = user.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === 'all' || user.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
  const paginatedUsers = filteredUsers.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const columns = [
    {
      key: 'user',
      header: 'Usuario',
      render: (_: any, user: SystemUser) => (
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 dark:bg-white/5 rounded-xl flex items-center justify-center text-slate-400 font-black">
            {user.full_name?.[0] || user.email[0].toUpperCase()}
          </div>
          <div>
            <div className={`${LIST_PRIMARY} truncate`}>{user.full_name || 'Sin nombre'}</div>
            <div className={LIST_SECONDARY}>{user.email}</div>
          </div>
        </div>
      )
    },
    {
      key: 'role',
      header: 'Rol',
      render: (_: any, user: SystemUser) => {
        const roleMap: Record<string, { variant: 'primary' | 'success' | 'info' | 'default' | 'danger'; label: string }> = {
          'super_admin': { variant: 'danger', label: 'Super Admin' },
          'admin': { variant: 'primary', label: 'Admin' },
          'empresa': { variant: 'success', label: 'Empresa' },
          'staff': { variant: 'info', label: 'Usuario Staff' },
          'agent': { variant: 'default', label: 'Agente' },
        };
        const cfg = roleMap[user.role] || roleMap.agent;
        return (
          <Badge variant={cfg.variant} size="xs" shape="rounded" icon={<Crown className="w-2.5 h-2.5" />}>
            {cfg.label}
          </Badge>
        );
      }
    },
    {
      key: 'org',
      header: 'Organización',
      render: (_: any, user: SystemUser) => (
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Building className="w-3.5 h-3.5" />
          <span className="font-medium">
            {getOrganizationName(user.organization_id)}
          </span>
        </div>
      )
    },
    {
      key: 'time',
      header: 'Tiempo de Uso',
      render: (_: any, user: SystemUser) => (
        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
          <Clock className="w-3.5 h-3.5" />
          <span className="font-medium">
            {getUserUsageTime(user).days}d
          </span>
        </div>
      )
    },
  ];

  if (loading) return <PageLoader sectionName="Usuarios" />;

  return (
    <PageContainer>
      <PageHeader
        title="Gestión de"
        highlight="Usuarios"
        description="Administra el equipo de usuarios y sus roles dentro de las organizaciones."
        icon={UserPlus}
        action={
          <div className="flex items-center gap-3">
            <HeaderButton
              variant="ghost"
              onClick={() => setShowRolesInfo(true)}
              icon={<Info className="w-4 h-4" />}
            >
            </HeaderButton>
            <CountBadge count={users.length} />
            <HeaderButton variant="secondary" onClick={() => setIsModalOpen(true)} icon={<UserPlus className="w-4 h-4" />}>
              Nuevo Usuario
            </HeaderButton>
          </div>
        }
      />

      <PageBody>
        <TableCard>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchBar value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} placeholder="Buscar usuarios por nombre o email..." className="w-full flex-1" />
            <Dropdown
              value={roleFilter}
              onChange={(v) => setRoleFilter(v)}
              options={[
                { value: 'all', label: 'Todos los roles', icon: ListFilter },
                { value: 'super_admin', label: 'Super Admin', icon: Crown },
                { value: 'admin', label: 'Administrador', icon: ShieldCheck },
                { value: 'empresa', label: 'Empresa', icon: Building },
                { value: 'staff', label: 'Usuario Staff', icon: UserCog },
                { value: 'agent', label: 'Agente', icon: Headphones },
              ]}
            />
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>

          <ResponsiveList
            columns={columns}
            data={paginatedUsers}
            view={viewMode}
            getId={(row) => row.id}
            emptyMessage="No hay usuarios que coincidan con la búsqueda."
            pagination={{ currentPage, totalPages: Math.max(1, totalPages), onPageChange: setCurrentPage }}
            actions={(row) => [{ element: <KebabMenu actions={[
              { label: 'Editar', icon: <SettingsIcon className="w-3.5 h-3.5" />, onClick: () => setEditingUser(row) },
              { label: 'Eliminar', icon: <Trash2 className="w-3.5 h-3.5" />, onClick: () => setDeleteTarget(row.id), variant: 'danger' },
            ]} /> }]}
          />
        </TableCard>
      </PageBody>

      {/* Unified User Modal (Create/Edit) */}
      <Modal
        open={isModalOpen || !!editingUser}
        onClose={() => { setIsModalOpen(false); setEditingUser(null); }}
        title={editingUser ? 'Editar Usuario' : 'Nuevo Usuario'}
        icon={<div className="w-10 h-10 bg-gradient-to-br from-accent-500 to-accent-600 rounded-xl flex items-center justify-center shadow-lg">{editingUser ? <SettingsIcon className="w-5 h-5 text-white" /> : <UserPlus className="w-5 h-5 text-white" />}</div>}
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => { setIsModalOpen(false); setEditingUser(null); }}
              className="flex-1 h-11 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-slate-700 transition-all">
              Cancelar
            </button>
            <button type="submit" form="staff-form"
              className="flex-1 h-11 bg-gradient-to-r from-accent-500 to-accent-600 hover:from-accent-600 hover:to-accent-700 text-black rounded-xl font-black text-[10px] uppercase tracking-widest transition-all shadow-md">
              {editingUser ? 'Guardar Cambios' : 'Crear Usuario'}
            </button>
          </div>
        }
      >
        <form id="staff-form" onSubmit={editingUser ? handleUpdateUser : handleCreateUser} className="space-y-4">
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Nombre Completo <span className="text-red-400">*</span></label>
            <div className="relative">
              <input type="text" required value={editingUser ? (editingUser.full_name ?? '') : newUser.full_name}
                onChange={e => editingUser ? setEditingUser({ ...editingUser, full_name: e.target.value }) : setNewUser({ ...newUser, full_name: e.target.value })}
                className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400"
                placeholder="Ej. Juan Pérez" />
              <User className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Email Corporativo <span className="text-red-400">*</span></label>
            <div className="relative">
              <input type="email" required disabled={!!editingUser}
                value={editingUser ? editingUser.email : newUser.email}
                onChange={e => !editingUser && setNewUser({ ...newUser, email: e.target.value })}
                className={`w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400 ${editingUser ? 'opacity-50' : ''}`}
                placeholder="juan+fabpsandoval@gmail.com" />
              <Mail className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Rol</label>
              <Dropdown
                value={editingUser ? editingUser.role : newUser.role}
                onChange={v => editingUser ? setEditingUser({ ...editingUser, role: v as UserRole }) : setNewUser({ ...newUser, role: v as UserRole })}
                options={[
                  { value: 'agent', label: 'Agente' },
                  { value: 'staff', label: 'Usuario Staff' },
                  { value: 'empresa', label: 'Empresa' },
                  { value: 'admin', label: 'Administrador' },
                  { value: 'super_admin', label: 'Sistema' },
                ]}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Organización</label>
              <Dropdown
                value={editingUser ? (editingUser.organization_id || '') : (newUser.organization_id || '')}
                onChange={v => editingUser ? setEditingUser({ ...editingUser, organization_id: v }) : setNewUser({ ...newUser, organization_id: v })}
                placeholder="Global"
                options={orgs.map(org => ({ value: org.id, label: org.name }))}
              />
            </div>
          </div>
          {editingUser ? (
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Nueva Contraseña <span className="text-slate-300 normal-case font-medium">(opcional)</span></label>
              <div className="relative">
                <input type="password" value={editingUser.newPassword || ''} onChange={e => setEditingUser({ ...editingUser, newPassword: e.target.value })}
                  className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400"
                  placeholder="Dejar vacío para no cambiar" />
                <Lock className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Contraseña Temporal <span className="text-red-400">*</span></label>
              <div className="relative">
                <input type="password" required value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full h-10 px-3.5 bg-white dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-accent-500/20 focus:border-accent-500 transition-all placeholder:text-slate-400"
                  placeholder="••••••••" />
                <Lock className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Roles Info Modal */}
      <Modal
        open={showRolesInfo}
        onClose={() => setShowRolesInfo(false)}
        title="Roles del Sistema"
        size="lg"
        icon={<div className="w-11 h-11 rounded-2xl bg-accent-500/10 border border-accent-500/20 flex items-center justify-center"><Info className="w-5 h-5 text-accent-600" /></div>}
      >
        <div className="space-y-2">
          {[
            { role: 'super_admin', title: 'Super Admin', desc: 'Acceso total al sistema', perms: ['Global', 'Todas las orgs', 'Config'], color: 'text-red-500 bg-red-50 dark:bg-red-500/10' },
            { role: 'admin', title: 'Administrador', desc: 'Gestión completa de organización', perms: ['Usuarios', 'Config', 'Reportes'], color: 'text-amber-500 bg-amber-50 dark:bg-amber-500/10' },
            { role: 'empresa', title: 'Empresa', desc: 'Acceso a datos de negocio', perms: ['Clientes', 'Reportes', 'Campañas'], color: 'text-blue-500 bg-blue-50 dark:bg-blue-500/10' },
            { role: 'staff', title: 'Usuario Staff', desc: 'Operación y atención diaria', perms: ['Chat', 'Clientes', 'Leads', 'Ajustes'], color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-500/10' },
            { role: 'agent', title: 'Agente', desc: 'Atención básica a clientes', perms: ['Chat', 'Clientes', 'Conocimiento', 'Ajustes'], color: 'text-slate-500 bg-slate-50 dark:bg-slate-500/10' },
          ].map((r) => (
            <div key={r.role} className="flex items-start gap-3 p-3 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
              <div className={`shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-[10px] font-bold ${r.color}`}>
                {r.title.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{r.title}</h4>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">{r.desc}</span>
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {r.perms.map((perm, i) => (
                    <span key={i} className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-md">
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteUser}
        title="Eliminar usuario"
        message="¿Estás seguro de que deseas eliminar este usuario? Esta acción no se puede deshacer."
        confirmText="Eliminar"
        variant="danger"
      />
    </PageContainer>
  );
};

