import { StatusBadge } from '../../../components/ui/StatusBadge';
import type { ReactNode } from 'react';
import { CompactPageHeader } from '../../../components/layout/PageHeader';
import { PageBody } from '../../../components/layout/PageBody';
import { PageContainer } from '../../../components/layout/PageContainer';

export function ConnectionSetup({ title, children, sidebar }: {
  title: string;
  children: ReactNode;
  sidebar?: ReactNode;
}) {
  return (
    <PageContainer>
      <PageBody className="pt-4">
        <CompactPageHeader title={title} />
        <div className={sidebar
          ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
          : 'mx-auto max-w-3xl'}>
          <div className="min-w-0 space-y-4">{children}</div>
          {sidebar && <aside className="min-w-0">{sidebar}</aside>}
        </div>
      </PageBody>
    </PageContainer>
  );
}

export function SetupSteps({ steps }: { steps: ReactNode[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((step, index) => (
        <li key={index} className="crm-copy flex items-start gap-3">
          <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 font-semibold dark:bg-white/10">
            {index + 1}
          </span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}

export function ChannelHeading({ title, icon, status, description }: {
  title: string;
  icon: ReactNode;
  status: string;
  description?: string;
}) {
  return (
    <div className="flex items-start gap-4">
      <div aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-inset ring-slate-200 dark:bg-white/5 dark:ring-white/10">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="crm-section min-w-0 break-words">{title}</h2>
          <StatusBadge status={status} />
        </div>
        {description && <p className="crm-copy mt-1">{description}</p>}
      </div>
    </div>
  );
}

export function ChannelGuide({ title, steps, note }: { title: string; steps: ReactNode[]; note?: string }) {
  return (
    <section className="card-panel space-y-4 p-4 sm:p-5">
      <h2 className="crm-section">{title}</h2>
      <SetupSteps steps={steps} />
      {note && <p className="crm-copy border-t border-slate-200 pt-3 dark:border-white/10">{note}</p>}
    </section>
  );
}
