import { useState, type ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Users, KeyRound } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { HeaderButton } from '../../../components/ui/HeaderButton';
import { CountBadge } from '../../../components/ui/CountBadge';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { PageLoader } from '../../../components/layout/PageLoader';
import { DataTable } from '../../../components/ui/DataTable';
import { SearchBar } from '../../../components/ui/SearchBar';
import { FilterSelect } from '../../../components/ui/FilterSelect';
import { ViewToggle, ViewMode } from '../../../components/ui/ViewToggle';
import { TableCard } from '../../../components/ui/TableCard';
import { GridCard } from '../../../components/ui/GridCard';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { LIST_SECONDARY } from '../../../components/ui/listStyles';
import { Dropdown } from '../../../components/ui/Dropdown';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Card } from '../../../components/ui/Card';
import { TagChip } from '../../../components/ui/TagChip';
import { useAuth } from '../../../contexts/AuthContext';
import { useNotifications } from '../../../contexts/NotificationContext';
import {
  getOrganizationMembers,
  updateOrganizationMemberRole,
  getAccessContext,
} from '../../../services/api';
import { queryKeys } from '../../../services/queryKeys';
import { usePermissions } from '../../../hooks/usePermissions';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Administrador',
  empresa: 'Empresa',
  staff: 'Staff',
  agent: 'Agente',
  supervisor: 'Supervisor',
};

const ASSIGNABLE_ROLES = [
  { value: 'admin', label: 'Administrador' },
  { value: 'staff', label: 'Staff' },
  { value: 'agent', label: 'Agente' },
];

export const RolesPermissions = ({ embedded = false }: { embedded?: boolean }) => {
  const { user, organizationId } = useAuth();
  const { can } = usePermissions();
  const { addNotification } = useNotifications();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const canManageRoles = ['admin', 'super_admin', 'empresa'].includes(user?.role || '') && can('team.manage');

  const rolesQuery = useQuery({
    queryKey: queryKeys.settings.members(organizationId),
    queryFn: async () => {
      const [membersData, accessData] = await Promise.all([
        getOrganizationMembers().catch(() => []),
        getAccessContext().catch(() => null),
      ]);
      return {
        members: Array.isArray(membersData) ? membersData : [],
        permissions: accessData?.access?.permissions || [],
        myRole: accessData?.access?.role || user?.role || '',
      };
    },
  });
  const members = rolesQuery.data?.members || [];
  const permissions = rolesQuery.data?.permissions || [];
  const myRole = rolesQuery.data?.myRole || '';
  const loading = rolesQuery.isLoading;
  const loadError = rolesQuery.isError
    ? ((rolesQuery.error as any)?.response?.data?.error || 'No se pudo cargar la información de roles')
    : null;
  const fetchData = () => rolesQuery.refetch();

  const roleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      updateOrganizationMemberRole(memberId, role),
    onSuccess: (_data, { memberId, role }) => {
      queryClient.setQueryData(queryKeys.settings.members(organizationId), (old: any) =>
        old ? { ...old, members: old.members.map((m: any) => m.id === memberId ? { ...m, role } : m) } : old
      );
    },
  });

  const handleRoleChange = async (memberId: string, role: string) => {
    setUpdatingId(memberId);
    try {
      await roleMutation.mutateAsync({ memberId, role });
      addNotification({ type: 'success', title: 'Rol actualizado', message: 'El rol del miembro fue actualizado' });
    } catch (err: any) {
      addNotification({ type: 'error', title: 'Error', message: err?.response?.data?.error || 'No se pudo actualizar el rol' });
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = members.filter(m => {
    const name = m.full_name || m.name || '';
    const email = m.email || '';
    const matchesSearch = name.toLowerCase().includes(searchTerm.toLowerCase()) || email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = filterRole === 'all' || (m.role || 'agent') === filterRole;
    return matchesSearch && matchesRole;
  });

  const columns = [
    {
      key: 'member',
      header: 'Miembro',
      render: (_: any, m: any) => (
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-500/10 flex items-center justify-center text-accent-500 font-black text-xs shrink-0">
            {(m.full_name || m.name || m.email || '?').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white truncate">{m.full_name || m.name || 'Sin nombre'}</p>
            <p className={LIST_SECONDARY}>{m.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Rol',
      render: (value: string, m: any) => {
        if (canManageRoles && m.id !== user?.id) {
          return (
            <Dropdown
              value={value || 'agent'}
              onChange={(v) => { if (updatingId !== m.id) handleRoleChange(m.id, v); }}
              options={ASSIGNABLE_ROLES}
            />
          );
        }
        return <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{ROLE_LABELS[value] || value || 'Agente'}</span>;
      },
    },
    { key: 'status', header: 'Estado', render: (value: string) => <StatusBadge status={value || 'active'} /> },
  ];

  const roleActions = (
    <div className="flex items-center gap-3">
      <CountBadge count={members.length} />
    </div>
  );

  const Wrapper = embedded ? ({ children }: { children: ReactNode }) => <div className="space-y-4">{children}</div> : PageContainer;
  const BodyWrapper = embedded ? ({ children }: { children: ReactNode }) => <>{children}</> : PageBody;

  if (loading) return <PageLoader sectionName="Roles y Permisos" />;

  return (
    <Wrapper>
      {!embedded ? (
        <PageHeader
          title="Roles y Permisos"
          description="Roles del equipo y permisos de tu usuario"
          action={roleActions}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-white">Roles y Permisos</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Roles del equipo y permisos de tu usuario.</p>
          </div>
          {roleActions}
        </div>
      )}
      <BodyWrapper>
        <div className="space-y-4">
          <Card>
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-accent-500/10 rounded-xl text-accent-500 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Tu rol: {ROLE_LABELS[myRole] || myRole || '—'}
                </p>
                <p className={LIST_SECONDARY}>
                  {permissions.length > 0
                    ? `${permissions.length} permisos asignados por el backend`
                    : 'Los permisos se validan en el servidor para cada operación.'}
                </p>
                {permissions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {permissions.slice(0, 12).map(p => (
                      <TagChip key={p}>{p}</TagChip>
                    ))}
                    {permissions.length > 12 && (
                      <span className={LIST_SECONDARY}>+{permissions.length - 12} más</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </Card>

          <TableCard>
            <div className="flex flex-col lg:flex-row gap-4 mb-4">
              <SearchBar
                placeholder="Buscar miembros..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              />
              <div className="flex flex-wrap items-center gap-3">
                <FilterSelect
                  value={filterRole}
                  onChange={(v) => { setFilterRole(v); setCurrentPage(1); }}
                  options={[
                    { value: 'all', label: 'Todos los roles' },
                    { value: 'admin', label: 'Administrador' },
                    { value: 'staff', label: 'Staff' },
                    { value: 'agent', label: 'Agente' },
                  ]}
                />
                <ViewToggle value={viewMode} onChange={setViewMode} />
              </div>
            </div>

            {loadError ? (
              <ErrorState message={loadError} onRetry={fetchData} />
            ) : viewMode === 'grid' ? (
              filtered.length === 0 ? (
                <EmptyState icon={Users} title="Sin miembros" description="No hay miembros que coincidan con los filtros." />
              ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filtered.map((member) => (
                  <GridCard
                    key={member.id}
                    icon={<ShieldCheck className="w-5 h-5" />}
                    title={member.full_name || member.name || member.email}
                    subtitle={member.email}
                    status={<StatusBadge status={member.status || 'active'} />}
                    actions={
                      canManageRoles && member.id !== user?.id ? (
                        <Dropdown
                          value={member.role || 'agent'}
                          onChange={(v) => { if (updatingId !== member.id) handleRoleChange(member.id, v); }}
                          options={ASSIGNABLE_ROLES}
                        />
                      ) : (
                        <span className={LIST_SECONDARY}>{ROLE_LABELS[member.role] || member.role}</span>
                      )
                    }
                  />
                ))}
              </div>
              )
            ) : (
              <DataTable
                data={filtered}
                columns={columns}
                pagination={{ currentPage, totalPages: Math.ceil(filtered.length / 10) || 1, onPageChange: setCurrentPage }}
              />
            )}
          </TableCard>
        </div>
      </BodyWrapper>
    </Wrapper>
  );
};
