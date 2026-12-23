import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Building2, Mail, User } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { acceptOrganizationInvitation, previewOrganizationInvitation } from '../../../services/api';
import {
  AuthAlert,
  AuthButton,
  AuthField,
  AuthHeading,
  PasswordField,
  authLinkClass,
  fieldVariants,
  staggerContainer,
} from '../components/AuthControls';

interface InvitationPreview {
  email: string;
  role: string;
  status: string;
  expires_at: string;
  organizations?: { name?: string; logo_url?: string | null; primary_color?: string | null } | null;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  staff: 'Usuario común',
  agent: 'Agente',
};

export const InvitationForm = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { login: setAuthSession } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setLoading(false);
      setError('El enlace de invitación no contiene un token válido.');
      return;
    }

    void previewOrganizationInvitation(token)
      .then((data) => {
        if (!cancelled) setInvitation(data);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.response?.data?.error || 'No se pudo cargar la invitación.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [token]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (fullName.trim().length < 2) {
      setError('Ingresa tu nombre completo.');
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setError('La contraseña debe tener entre 8 y 128 caracteres.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const data = await acceptOrganizationInvitation({ token, fullName: fullName.trim(), password });
      await setAuthSession(data.user, data.organizationId, data.access?.permissions || [], data.primaryOrganizationId || data.user.organization_id || null);
      navigate('/');
    } catch (err: any) {
      setError(err.response?.data?.error || 'No se pudo aceptar la invitación.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-slate-500">Cargando invitación...</p>;
  }

  if (!invitation) {
    return (
      <div className="space-y-5 text-center">
        <AuthHeading title="Invitación no disponible" subtitle="El enlace puede haber expirado o sido revocado." />
        <AuthAlert>{error || 'Invitación inválida.'}</AuthAlert>
        <Link to="/login" className={authLinkClass}>Ir a iniciar sesión</Link>
      </div>
    );
  }

  const organization = invitation.organizations;

  return (
    <motion.form
      onSubmit={handleSubmit}
      noValidate
      initial="hidden"
      animate="show"
      variants={staggerContainer}
      className="space-y-4"
    >
      <AuthHeading
        title={`Únete a ${organization?.name || 'la tienda'}`}
        subtitle={`Te invitaron como ${ROLE_LABELS[invitation.role] || invitation.role}.`}
      />

      {organization?.logo_url && (
        <img src={organization.logo_url} alt={organization.name || 'Logo de la tienda'} className="mx-auto h-12 w-12 rounded-xl object-contain" />
      )}

      <AuthField
        label="Correo invitado"
        icon={Mail}
        type="email"
        value={invitation.email}
        readOnly
        disabled
        containerClassName="opacity-70"
      />
      <AuthField
        label="Nombre completo"
        icon={User}
        name="fullName"
        autoComplete="name"
        placeholder="Ana Pérez"
        value={fullName}
        onChange={(event) => { setFullName(event.target.value); setError(null); }}
      />
      <PasswordField
        label="Contraseña"
        name="password"
        autoComplete="current-password"
        placeholder="Ingresa una contraseña segura"
        hint="Mínimo 8 caracteres"
        value={password}
        onChange={(event) => { setPassword(event.target.value); setError(null); }}
      />
      <p className="text-[11px] leading-relaxed text-slate-400">
        Si ya tienes una cuenta, usa tu contraseña actual. Si es tu primer acceso, esta será la contraseña de tu cuenta.
      </p>

      <AnimatePresence initial={false}>{error && <AuthAlert>{error}</AuthAlert>}</AnimatePresence>

      <motion.div variants={fieldVariants}>
        <AuthButton type="submit" loading={submitting} loadingLabel="Aceptando invitación...">
          Aceptar invitación
          <ArrowRight className="h-4 w-4" />
        </AuthButton>
      </motion.div>
      <motion.p variants={fieldVariants} className="flex items-center justify-center gap-1.5 text-center text-[12px] text-slate-500">
        <Building2 className="h-3.5 w-3.5" />
        Esta invitación vence el {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(new Date(invitation.expires_at))}
      </motion.p>
    </motion.form>
  );
};
