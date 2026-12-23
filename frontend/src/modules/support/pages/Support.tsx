import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { Card } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { UserCheck, Bot, ArrowRight, Headphones, MessageCircle, Mail, Phone, Shield, Info } from 'lucide-react';

export const Support = () => {
  const modules = [
    {
      title: 'Agentes',
      description: 'Estado, carga de trabajo y métricas por agente',
      icon: UserCheck,
      path: '/agents',
      color: 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400',
    },
    {
      title: 'Base de Conocimiento',
      description: 'Contenido para respuestas automáticas del bot',
      icon: Bot,
      path: '/knowledge-bases',
      color: 'bg-accent-500/10 text-accent-600 dark:text-accent-400',
    },
    {
      title: 'Automatización',
      description: 'Cómo crear y gestionar flujos de trabajo automatizados',
      icon: MessageCircle,
      path: '/automation',
      color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
    },
    {
      title: 'CRM',
      description: 'Gestión de clientes, oportunidades y embudo de ventas',
      icon: UserCheck,
      color: 'bg-green-500/10 text-green-600 dark:text-green-400',
      path: '/crm',
    },
    {
      title: 'Billing',
      description: 'Planificación, suscripciones y gestión de pagos',
      icon: Mail,
      color: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400',
      path: '/billing',
    },
    {
      title: 'Integraciones',
      description: 'Conexiones con WhatsApp, Instagram, TikTok y más',
      icon: Phone,
      color: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
      path: '/integrations',
    },
  ];

  const contactOptions = [
    {
      title: 'Chat en Vivo',
      description: 'Conéctate con un agente en tiempo real',
      href: 'https://sparkbot.io/live-chat',
      external: true,
    },
    {
      title: 'Soporte por Email',
      description: 'Envía un ticket a nuestro equipo de soporte',
      href: 'mailto:support@sparkbot.io',
      external: true,
    },
    {
      title: 'Base de Conocimiento',
      description: 'Artículos y guías paso a paso',
      href: 'https://help.sparkbot.io',
      external: true,
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Ayuda y Soporte"
        description="Manuales, guías y contacto con el equipo"
        icon={Info}
      />
      <PageBody>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {modules.map((module, index) => {
            const Icon = module.icon;
            const hasPath = module.path && module.path !== '';
            return (
              <Card key={index} className="hover:shadow-md transition-shadow cursor-pointer">
                <div className="p-6">
                  <div className={`w-12 h-12 ${module.color} rounded-lg flex items-center justify-center mb-4`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    {module.title}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                    {module.description}
                  </p>
                  {hasPath && (
                    <Button variant="outline" size="sm" rightIcon={<ArrowRight className="w-4 h-4" />}>
                      {module.path === '/integrations' ? 'Ver integraciones' : 'Acceder'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        <div className="mt-8 p-6 bg-slate-50 dark:bg-slate-900 rounded-lg">
          <h3 className="text-xl font-semibold text-slate-900 dark:text-white mb-4">
            Contactar con Soporte
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            ¿Necesitas ayuda específica? Elige la forma de contactar con nuestro equipo.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {contactOptions.map((option, index) => (
              <Card
                key={index}
                className="p-5 hover:shadow-md transition-shadow cursor-pointer border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <div className={`w-10 h-10 ${option.external ? 'bg-slate-100 dark:bg-slate-800 rounded-lg' : 'bg-primary-100 dark:bg-primary-900'} flex items-center justify-center mb-3`}>
                  {option.external && <Info className="w-5 h-5 text-slate-500" />}
                  {!option.external && <UserCheck className="w-5 h-5 text-primary-600" />}
                </div>
                <h4 className="font-medium text-slate-900 dark:text-white mb-2">
                  {option.title}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {option.description}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </PageBody>
    </PageContainer>
  );
};
