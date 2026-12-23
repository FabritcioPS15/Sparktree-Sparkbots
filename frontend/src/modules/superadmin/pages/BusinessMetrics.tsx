import { BarChart3 } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { PageContainer } from '../../../components/layout/PageContainer';
import { PageBody } from '../../../components/layout/PageBody';
import { EmptyState } from '../../../components/ui/EmptyState';

export const BusinessMetrics = () => {
  return (
    <PageContainer>
      <PageHeader
        title="Métricas del Negocio"
        description="MRR, churn, cuentas activas/inactivas"
      />
      <PageBody>
        <EmptyState
          icon={BarChart3}
          title="Métricas en preparación"
          description="El tablero de métricas del negocio estará disponible cuando exista el endpoint que consolide facturación y suscripciones."
        />
      </PageBody>
    </PageContainer>
  );
};
