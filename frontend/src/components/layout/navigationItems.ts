import {
  LayoutDashboard, Users, MessageSquare, BarChart3,
  TrendingUp, Store,
  BookOpen, Clock, Workflow, MoreHorizontal,
  ShoppingBag, Tag, MessageSquareText, Sparkles,
  Bell, Webhook,
  Activity, Globe, DollarSign, BrainCircuit,
  Mail, Calendar as CalendarIcon,
  FileText, Megaphone, Cloud,
  Goal, ListTodo, Timer, Sun, UserCog
} from 'lucide-react';
import { SiDialogflow } from 'react-icons/si';
import { FaWhatsapp, FaTelegram, FaInstagram, FaFacebookMessenger, FaTiktok } from 'react-icons/fa';
import { IoShareSocialSharp } from 'react-icons/io5';
import type { Permission } from '../../types/permissions';
import { WhatsAppCloudIcon } from '../ui/WhatsAppCloudIcon';
import { WhatsAppQrIcon } from '../ui/WhatsAppQrIcon';

export interface SubMenuItem {
  label: string;
  path: string;
  icon?: any;
  permission?: Permission;
  subItems?: SubMenuItem[];
}

export interface MenuItem {
  icon: any;
  label: string;
  path: string;
  permission?: Permission;
  subItems?: SubMenuItem[];
}

export interface SidebarGroup {
  id: string;
  name: string;
  icon: any;
  roles?: string[];
  items: MenuItem[];
}

/**
 * V5 — Menú simplificado: cinco accesos de trabajo + "Más".
 * Fuente única de verdad del sidebar (la consumen Sidebar, el catálogo de
 * preferencias y las pruebas). Los `path` son los ids de módulo que el
 * backend valida en user_navigation_preferences: no renombrar sin alinear
 * backend/src/modules/users/navigationCatalog.ts.
 */
export const sidebarGroups: SidebarGroup[] = [
  {
    id: 'home', name: 'Inicio', icon: LayoutDashboard,
    items: [
      { icon: LayoutDashboard, label: 'Resumen', path: '/', permission: 'dashboard.read' },
      { icon: Sun, label: 'Mi día', path: '/my-day', permission: 'conversations.read' },
    ],
  },
  {
    id: 'inbox', name: 'Conversaciones', icon: MessageSquare,
    items: [
      { icon: MessageSquare, label: 'Conversaciones', path: '/conversations', permission: 'conversations.read' },
    ],
  },
  {
    id: 'sales', name: 'Ventas', icon: ShoppingBag,
    items: [
      { icon: FileText, label: 'Cotizaciones', path: '/cotizaciones', permission: 'quotes.read' },
      { icon: Store, label: 'Catálogos', path: '/catalogs', permission: 'catalogs.read' },
      { icon: ShoppingBag, label: 'Pedidos', path: '/orders', permission: 'orders.read' },
    ],
  },
  {
    id: 'clients', name: 'Clientes', icon: Users,
    items: [
      { icon: BarChart3, label: 'Resumen CRM', path: '/crm', permission: 'crm.read' },
      { icon: Users, label: 'Clientes', path: '/clients', permission: 'contacts.read' },
      { icon: TrendingUp, label: 'Leads', path: '/leads', permission: 'leads.read' },
      { icon: Goal, label: 'Pipeline', path: '/pipeline', permission: 'crm.read' },
    ],
  },
  {
    id: 'work', name: 'Trabajo', icon: ListTodo,
    items: [
      { icon: ListTodo, label: 'Tareas', path: '/tasks', permission: 'tasks.read' },
      { icon: CalendarIcon, label: 'Calendario', path: '/calendar', permission: 'calendar.read' },
      { icon: Bell, label: 'Recordatorios', path: '/reminders', permission: 'reminders.read' },
    ],
  },
  {
    id: 'more', name: 'Más', icon: MoreHorizontal,
    items: [
      {
        icon: IoShareSocialSharp,
        label: 'Canales',
        path: '/connections',
        permission: 'integrations.read',
        subItems: [
          {
            label: 'WhatsApp',
            path: '/whatsapp',
            icon: FaWhatsapp,
            subItems: [
              { label: 'Conectar por QR', path: '/whatsapp-qr', icon: WhatsAppQrIcon },
              { label: 'API de WhatsApp', path: '/whatsapp-api', icon: WhatsAppCloudIcon },
            ],
          },
          { label: 'Instagram', path: '/instagram-config', icon: FaInstagram },
          { label: 'TikTok', path: '/tiktok-config', icon: FaTiktok },
          { label: 'Telegram', path: '/telegram-config', icon: FaTelegram },
          { label: 'Messenger', path: '/facebook-config', icon: FaFacebookMessenger },
        ],
      },
      { icon: BarChart3, label: 'Analíticas', path: '/analytics', permission: 'reports.read' },
      { icon: FileText, label: 'Reportes', path: '/reports', permission: 'reports.read' },
      { icon: SiDialogflow, label: 'Automatizaciones', path: '/flow-manager', permission: 'automations.read' },
      { icon: MessageSquareText, label: 'Respuestas internas', path: '/message-templates', permission: 'templates.read' },
      { icon: Cloud, label: 'Plantillas de Meta', path: '/whatsapp-templates', permission: 'integrations.read' },
      { icon: BookOpen, label: 'Bases de conocimiento', path: '/knowledge-bases', permission: 'knowledge.read' },
      { icon: Megaphone, label: 'Campañas', path: '/campaigns', permission: 'campaigns.read' },
      { icon: Tag, label: 'Promociones', path: '/promotions', permission: 'promotions.read' },
      { icon: Mail, label: 'Redactar correo', path: '/email', permission: 'settings.read' },
      { icon: Timer, label: 'SLA', path: '/sla', permission: 'sla.read' },
      { icon: BrainCircuit, label: 'IA de SparkTree', path: '/ai', permission: 'ai.use' },
      {
        icon: UserCog, label: 'Agentes', path: '/agents', permission: 'team.read',
        subItems: [
          { label: 'Reglas, simulador e historial', path: '/assignment-rules', icon: Workflow, permission: 'conversations.assign' },
          { label: 'Horarios de atención', path: '/business-hours', icon: Clock, permission: 'automations.read' },
        ],
      },
    ],
  },
  {
    id: 'superadmin',
    name: 'Super Admin',
    icon: Globe,
    roles: ['super_admin'],
    items: [
      { icon: Globe, label: 'Todas las Empresas', path: '/superadmin/companies', permission: 'platform.manage' },
      { icon: Users, label: 'Usuarios y Roles', path: '/admin/staff', permission: 'platform.manage' },
      { icon: DollarSign, label: 'Métricas del Negocio', path: '/superadmin/business-metrics', permission: 'platform.manage' },
      { icon: Activity, label: 'Logs del Sistema', path: '/superadmin/system-logs', permission: 'platform.manage' },
      { icon: BrainCircuit, label: 'Proveedores de IA', path: '/ai/providers', permission: 'platform.manage' },
      { icon: Webhook, label: 'Webhooks / API', path: '/webhooks', permission: 'platform.manage' },
    ]
  }
];
