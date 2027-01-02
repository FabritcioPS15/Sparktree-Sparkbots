import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { lazy, Suspense, ReactNode } from 'react';
import { ThemeProvider } from './contexts/ThemeContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { WhatsAppProvider } from './contexts/WhatsAppContext';
import { ConnectionsProvider } from './contexts/ConnectionsContext';
import { Layout } from './components/layout/Layout';
import { AuthProvider } from './contexts/AuthContext';
import { CustomizationProvider } from './contexts/CustomizationContext';
import { Navigate } from 'react-router-dom';
import { PageLoader } from './components/layout/PageLoader';
import { NotificationsProvider, setUpNotifications, useNotifications } from 'reapop';
import { CustomNotification } from './components/ui/CustomNotification';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './services/queryClient';

// Configure reapop notifications
setUpNotifications({
  defaultProps: {
    position: 'top-right',
    dismissible: true,
    dismissAfter: 5000,
  }
});


// Lazy load pages for better performance
const Dashboard = lazy(() => import('./modules/dashboard/pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Users = lazy(() => import('./modules/crm/pages/Clients').then(module => ({ default: module.Clients })));
const Conversations = lazy(() => import('./modules/inbox/pages/Conversations').then(module => ({ default: module.Conversations })));
const Analytics = lazy(() => import('./modules/dashboard/pages/Analytics').then(module => ({ default: module.Analytics })));
const Settings = lazy(() => import('./modules/settings/pages/Settings').then(module => ({ default: module.Settings })));
const Billing = lazy(() => import('./modules/billing/pages/Billing').then(module => ({ default: module.Billing })));
const FlowManager = lazy(() => import('./modules/automation/pages/FlowManager').then(module => ({ default: module.FlowManager })));
const Leads = lazy(() => import('./modules/crm/pages/Leads').then(module => ({ default: module.Leads })));
const WhatsAppQR = lazy(() => import('./modules/inbox/pages/WhatsAppQR').then(module => ({ default: module.WhatsAppQR })));
const Connections = lazy(() => import('./modules/inbox/pages/Connections').then(module => ({ default: module.Connections })));
const Reports = lazy(() => import('./modules/reports/pages/Reports').then(module => ({ default: module.Reports })));
const BusinessProfileSetup = lazy(() => import('./modules/onboarding/pages/BusinessProfileSetup').then(module => ({ default: module.BusinessProfileSetup })));
const CustomFieldsSetup = lazy(() => import('./modules/onboarding/pages/CustomFieldsSetup').then(module => ({ default: module.CustomFieldsSetup })));
const Organizations = lazy(() => import('./modules/crm/pages/Organizations').then(module => ({ default: module.Organizations })));
const StaffManagement = lazy(() => import('./modules/hr/pages/StaffManagement').then(module => ({ default: module.StaffManagement })));
const AuthExperience = lazy(() => import('./modules/auth/AuthExperience').then(module => ({ default: module.AuthExperience })));
const TelegramConfig = lazy(() => import('./modules/inbox/pages/TelegramConfig').then(module => ({ default: module.TelegramConfig })));
const InstagramConfig = lazy(() => import('./modules/inbox/pages/InstagramConfig').then(module => ({ default: module.InstagramConfig })));
const FacebookConfig = lazy(() => import('./modules/inbox/pages/FacebookConfig').then(module => ({ default: module.FacebookConfig })));
const MetaOAuthCallback = lazy(() => import('./modules/inbox/pages/MetaOAuthCallback').then(module => ({ default: module.MetaOAuthCallback })));
const TikTokConfig = lazy(() => import('./modules/inbox/pages/TikTokConfig').then(module => ({ default: module.TikTokConfig })));
const CRM = lazy(() => import('./modules/crm/pages/CRM').then(module => ({ default: module.CRM })));
const Pipeline = lazy(() => import('./modules/crm/pages/Pipeline').then(module => ({ default: module.Pipeline })));

const Catalogs = lazy(() => import('./modules/crm/pages/Catalogs').then(module => ({ default: module.Catalogs })));

// New modules
const Orders = lazy(() => import('./modules/orders/pages/Orders').then(module => ({ default: module.Orders })));
const Promotions = lazy(() => import('./modules/promotions/pages/Promotions').then(module => ({ default: module.Promotions })));
const MessageTemplates = lazy(() => import('./modules/automation/pages/MessageTemplates').then(module => ({ default: module.MessageTemplates })));
const AssignmentRules = lazy(() => import('./modules/automation/pages/AssignmentRules').then(module => ({ default: module.AssignmentRules })));
const Sla = lazy(() => import('./modules/sla/pages/Sla').then(module => ({ default: module.Sla })));
const MyDay = lazy(() => import('./modules/workqueue/pages/MyDay').then(module => ({ default: module.MyDay })));
const BusinessHours = lazy(() => import('./modules/automation/pages/BusinessHours').then(module => ({ default: module.BusinessHours })));
const Agents = lazy(() => import('./modules/support/pages/Agents').then(module => ({ default: module.Agents })));
const KnowledgeBases = lazy(() => import('./modules/automation/pages/KnowledgeBases').then(module => ({ default: module.KnowledgeBases })));
const Support = lazy(() => import('./modules/support/pages/Support').then(module => ({ default: module.Support })));
const Notifications = lazy(() => import('./modules/system/pages/Notifications').then(module => ({ default: module.Notifications })));
const Webhooks = lazy(() => import('./modules/system/pages/Webhooks').then(module => ({ default: module.Webhooks })));
const Plans = lazy(() => import('./modules/billing/pages/Plans').then(module => ({ default: module.Plans })));
const AIProviderSettings = lazy(() => import('./modules/ai/pages/AIProviderSettings').then(module => ({ default: module.AIProviderSettings })));
const OrganizationAISettings = lazy(() => import('./modules/ai/pages/OrganizationAISettings').then(module => ({ default: module.OrganizationAISettings })));
const Payments = lazy(() => import('./modules/billing/pages/Payments').then(module => ({ default: module.Payments })));
const Usage = lazy(() => import('./modules/billing/pages/Usage').then(module => ({ default: module.Usage })));
const RolesPermissions = lazy(() => import('./modules/system/pages/RolesPermissions').then(module => ({ default: module.RolesPermissions })));
const AuditLogs = lazy(() => import('./modules/system/pages/AuditLogs').then(module => ({ default: module.AuditLogs })));
const Companies = lazy(() => import('./modules/superadmin/pages/Companies').then(module => ({ default: module.Companies })));
const BusinessMetrics = lazy(() => import('./modules/superadmin/pages/BusinessMetrics').then(module => ({ default: module.BusinessMetrics })));
const SystemLogs = lazy(() => import('./modules/superadmin/pages/SystemLogs').then(module => ({ default: module.SystemLogs })));
const Email = lazy(() => import('./modules/email/pages/Email').then(module => ({ default: module.Email })));
const Calendar = lazy(() => import('./modules/calendar/pages/Calendar').then(module => ({ default: module.Calendar })));
const Tasks = lazy(() => import('./modules/tasks/pages/Tasks').then(module => ({ default: module.Tasks })));
const WhatsAppAPI = lazy(() => import('./modules/inbox/pages/WhatsAppAPI').then(module => ({ default: module.WhatsAppAPI })));
const WhatsAppLines = lazy(() => import('./modules/inbox/pages/WhatsAppLines').then(module => ({ default: module.WhatsAppLines })));
const WhatsAppTemplates = lazy(() => import('./modules/inbox/pages/WhatsAppTemplates').then(module => ({ default: module.WhatsAppTemplates })));
const Cotizaciones = lazy(() => import('./modules/crm/pages/Cotizaciones').then(module => ({ default: module.Cotizaciones })));
const Campaigns = lazy(() => import('./modules/campaigns/pages/Campaigns').then(module => ({ default: module.Campaigns })));
const Reminders = lazy(() => import('./modules/reminders/pages/Reminders').then(module => ({ default: module.Reminders })));
const Surveys = lazy(() => import('./modules/surveys/pages/Surveys').then(module => ({ default: module.Surveys })));
const CsatSurvey = lazy(() => import('./modules/surveys/pages/CsatSurvey').then(module => ({ default: module.CsatSurvey })));

// V5 — alias heredados: redirigen a la ruta canónica conservando query y hash.
const LegacyRedirect = ({ to }: { to: string }) => {
  const location = useLocation();
  return <Navigate to={{ pathname: to, search: location.search, hash: location.hash }} replace />;
};

function AppContent() {
  return (
    <Routes>
      <Route element={<Suspense fallback={<PageLoader sectionName="Acceso" isInitial />}><AuthExperience /></Suspense>}>
        <Route path="/login" element={null} />
        <Route path="/register" element={null} />
        <Route path="/recover-password" element={null} />
        <Route path="/accept-invitation" element={null} />
      </Route>
      {/* Encuesta CSAT pública — sin sesión (el cliente final califica desde el link) */}
      <Route path="/survey/:token" element={<Suspense fallback={<PageLoader sectionName="Encuesta" isInitial />}><CsatSurvey /></Suspense>} />
      <Route path="/" element={<Suspense fallback={<PageLoader sectionName="Dashboard" />}><ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/clients" element={<Suspense fallback={<PageLoader sectionName="Clientes" />}><ProtectedRoute><Layout><Users /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/clients/potentials" element={<LegacyRedirect to="/leads" />} />
      <Route path="/conversations" element={<Suspense fallback={<PageLoader sectionName="Conversaciones" />}><ProtectedRoute><Layout fullWidth noPadding noHeader><Conversations /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/conversations/:id" element={<Suspense fallback={<PageLoader sectionName="Conversación" />}><ProtectedRoute><Layout fullWidth noPadding noHeader><Conversations /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/my-day" element={<Suspense fallback={<PageLoader sectionName="Mi día" />}><ProtectedRoute><Layout><MyDay /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/catalogs" element={<Suspense fallback={<PageLoader sectionName="Catálogos" />}><ProtectedRoute><Layout><Catalogs /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/leads" element={<Suspense fallback={<PageLoader sectionName="Todos los leads" />}><ProtectedRoute><Layout><Leads /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/flows" element={<LegacyRedirect to="/flow-manager" />} />
      <Route path="/flow-manager" element={<Suspense fallback={<PageLoader sectionName="Automatizaciones" />}><ProtectedRoute><Layout><FlowManager /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/analytics" element={<Suspense fallback={<PageLoader sectionName="Analíticas" />}><ProtectedRoute><Layout><Analytics /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/reports" element={<Suspense fallback={<PageLoader sectionName="Reportes" />}><ProtectedRoute><Layout><Reports /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/billing" element={<Suspense fallback={<PageLoader sectionName="Facturación" />}><ProtectedRoute><Layout><Billing /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/settings" element={<Suspense fallback={<PageLoader sectionName="Ajustes" />}><ProtectedRoute><Layout><Settings /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/business-setup" element={<Suspense fallback={<PageLoader sectionName="Perfil del negocio" />}><ProtectedRoute><Layout><BusinessProfileSetup /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/custom-fields" element={<Suspense fallback={<PageLoader sectionName="Campos del negocio" />}><ProtectedRoute><Layout><CustomFieldsSetup /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/whatsapp-qr" element={<Suspense fallback={<PageLoader sectionName="WhatsApp" />}><ProtectedRoute><Layout><WhatsAppQR /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/whatsapp" element={<Suspense fallback={<PageLoader sectionName="Líneas de WhatsApp" />}><ProtectedRoute><Layout><WhatsAppLines /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/whatsapp-api" element={<Suspense fallback={<PageLoader sectionName="WhatsApp API" />}><ProtectedRoute><Layout><WhatsAppAPI /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/connections" element={<Suspense fallback={<PageLoader sectionName="Conexiones" />}><ProtectedRoute><Layout><Connections /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/telegram-config" element={<Suspense fallback={<PageLoader sectionName="Telegram" />}><ProtectedRoute><Layout><TelegramConfig /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/instagram-config" element={<Suspense fallback={<PageLoader sectionName="Instagram" />}><ProtectedRoute><Layout><InstagramConfig /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/facebook-config" element={<Suspense fallback={<PageLoader sectionName="Facebook Messenger" />}><ProtectedRoute><Layout><FacebookConfig /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/meta/callback" element={<Suspense fallback={<PageLoader sectionName="Autorización de Meta" />}><ProtectedRoute><Layout><MetaOAuthCallback /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/tiktok-config" element={<Suspense fallback={<PageLoader sectionName="TikTok" />}><ProtectedRoute><Layout><TikTokConfig /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/admin/organizations" element={<Suspense fallback={<PageLoader sectionName="Organizaciones" />}><ProtectedRoute><Layout><Organizations /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/admin/staff" element={<Suspense fallback={<PageLoader sectionName="Personal" />}><ProtectedRoute><Layout><StaffManagement /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/crm" element={<Suspense fallback={<PageLoader sectionName="CRM" />}><ProtectedRoute><Layout><CRM /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/pipeline" element={<Suspense fallback={<PageLoader sectionName="Embudo de ventas" />}><ProtectedRoute><Layout><Pipeline /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/email" element={<Suspense fallback={<PageLoader sectionName="Correo" />}><ProtectedRoute><Layout><Email /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/calendar" element={<Suspense fallback={<PageLoader sectionName="Calendario" />}><ProtectedRoute><Layout><Calendar /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/tasks" element={<Suspense fallback={<PageLoader sectionName="Tareas" />}><ProtectedRoute><Layout><Tasks /></Layout></ProtectedRoute></Suspense>} />
      
      {/* New modules - Negocio */}
      <Route path="/orders" element={<Suspense fallback={<PageLoader sectionName="Pedidos" />}><ProtectedRoute><Layout><Orders /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/promotions" element={<Suspense fallback={<PageLoader sectionName="Promociones" />}><ProtectedRoute><Layout><Promotions /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/campaigns" element={<Suspense fallback={<PageLoader sectionName="Campañas" />}><ProtectedRoute><Layout><Campaigns /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/reminders" element={<Suspense fallback={<PageLoader sectionName="Recordatorios" />}><ProtectedRoute><Layout><Reminders /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/cotizaciones" element={<Suspense fallback={<PageLoader sectionName="Cotizaciones" />}><ProtectedRoute><Layout><Cotizaciones /></Layout></ProtectedRoute></Suspense>} />
      
      {/* New modules - Automatización */}
      <Route path="/message-templates" element={<Suspense fallback={<PageLoader sectionName="Plantillas" />}><ProtectedRoute><Layout><MessageTemplates /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/assignment-rules" element={<Suspense fallback={<PageLoader sectionName="Reglas de Asignación" />}><ProtectedRoute><Layout><AssignmentRules /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/sla" element={<Suspense fallback={<PageLoader sectionName="SLA" />}><ProtectedRoute><Layout><Sla /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/surveys" element={<Suspense fallback={<PageLoader sectionName="Encuestas" />}><ProtectedRoute><Layout><Surveys /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/business-hours" element={<Suspense fallback={<PageLoader sectionName="Horarios de Atención" />}><ProtectedRoute><Layout><BusinessHours /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/knowledge-bases" element={<Suspense fallback={<PageLoader sectionName="Knowledge Bases" />}><ProtectedRoute><Layout><KnowledgeBases /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/whatsapp-templates" element={<Suspense fallback={<PageLoader sectionName="Templates WhatsApp" />}><ProtectedRoute><Layout><WhatsAppTemplates /></Layout></ProtectedRoute></Suspense>} />
      
      {/* New modules - Atención */}
      <Route path="/support" element={<Suspense fallback={<PageLoader sectionName="Atención" />}><ProtectedRoute><Layout><Support /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/agents" element={<Suspense fallback={<PageLoader sectionName="Agentes" />}><ProtectedRoute><Layout><Agents /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/knowledge-base" element={<LegacyRedirect to="/knowledge-bases" />} />
      
      {/* New modules - Sistema */}
      <Route path="/notifications" element={<Suspense fallback={<PageLoader sectionName="Notificaciones" />}><ProtectedRoute><Layout><Notifications /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/webhooks" element={<Suspense fallback={<PageLoader sectionName="Webhooks" />}><ProtectedRoute><Layout><Webhooks /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/roles-permissions" element={<Suspense fallback={<PageLoader sectionName="Roles y Permisos" />}><ProtectedRoute><Layout><RolesPermissions /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/audit-logs" element={<Suspense fallback={<PageLoader sectionName="Auditoría" />}><ProtectedRoute><Layout><AuditLogs /></Layout></ProtectedRoute></Suspense>} />
      
      {/* New modules - Facturación */}
      <Route path="/billing/plans" element={<Suspense fallback={<PageLoader sectionName="Planes" />}><ProtectedRoute><Layout><Plans /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/billing/payments" element={<Suspense fallback={<PageLoader sectionName="Pagos" />}><ProtectedRoute><Layout><Payments /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/billing/usage" element={<Suspense fallback={<PageLoader sectionName="Uso" />}><ProtectedRoute><Layout><Usage /></Layout></ProtectedRoute></Suspense>} />
      
      {/* New modules - Super Admin */}
      <Route path="/superadmin/companies" element={<Suspense fallback={<PageLoader sectionName="Empresas" />}><ProtectedRoute><Layout><Companies /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/superadmin/business-metrics" element={<Suspense fallback={<PageLoader sectionName="Métricas del Negocio" />}><ProtectedRoute><Layout><BusinessMetrics /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/superadmin/system-logs" element={<Suspense fallback={<PageLoader sectionName="Logs del Sistema" />}><ProtectedRoute><Layout><SystemLogs /></Layout></ProtectedRoute></Suspense>} />
      
      {/* AI / LLM */}
      <Route path="/ai/providers" element={<Suspense fallback={<PageLoader sectionName="Proveedores de IA" />}><ProtectedRoute><Layout><AIProviderSettings /></Layout></ProtectedRoute></Suspense>} />
      <Route path="/ai" element={<Suspense fallback={<PageLoader sectionName="IA de SparkTree" />}><ProtectedRoute><Layout><OrganizationAISettings /></Layout></ProtectedRoute></Suspense>} />
      
      <Route path="/multi-whatsapp" element={<Navigate to="/whatsapp" replace />} />
    </Routes>
  );
}

const GlobalNotifications = () => {
  const { notifications, dismissNotification } = useNotifications();
  return (
    <div
      style={{
        position: 'fixed',
        top: '1rem',
        right: '1rem',
        width: 'min(24rem, calc(100vw - 2rem))',
        zIndex: 'var(--z-toast)',
        maxWidth: 'calc(100vw - 2rem)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        pointerEvents: 'none',
      }}
    >
      {notifications.map((notification) => (
        <CustomNotification
          key={notification.id}
          notification={notification}
          dismissNotification={dismissNotification}
        />
      ))}
    </div>
  );
};

// Lazy-load MUI LocalizationProvider para no cargar el pesado chunk de DatePicker
// en el primer paint. Tras la primera carga queda cacheado.
const AppLocalizationProvider = lazy(async () => {
  const [{ LocalizationProvider }, { AdapterDayjs }] = await Promise.all([
    import('@mui/x-date-pickers/LocalizationProvider'),
    import('@mui/x-date-pickers/AdapterDayjs'),
  ]);
  return {
    default: ({ children }: { children: ReactNode }) => (
      <LocalizationProvider dateAdapter={AdapterDayjs}>{children}</LocalizationProvider>
    ),
  };
});

function App() {
  return (
    <Suspense fallback={null}>
    <AppLocalizationProvider>
    <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <NotificationsProvider>
          <AuthProvider>
            <NotificationProvider>
            <ConnectionsProvider>
              <WhatsAppProvider>
                <CustomizationProvider>
                <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                  <AppContent />
                  <GlobalNotifications />
                </BrowserRouter>
                </CustomizationProvider>
              </WhatsAppProvider>
            </ConnectionsProvider>
            </NotificationProvider>
          </AuthProvider>
      </NotificationsProvider>
    </ThemeProvider>
    </QueryClientProvider>
    </AppLocalizationProvider>
    </Suspense>
  );
}

export default App;
