import { PlanFeature, PlanType } from '../../billing/plan.catalog';
import { Permission } from '../../access/catalog';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';
export type NotificationScope = 'user' | 'organization';

export interface NotificationAudience {
  userIds?: string[];
  roles?: string[];
  permissions?: Permission[];
  plans?: PlanType[];
  features?: PlanFeature[];
}

export interface NotificationInput {
  category: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  action?: { label: string; path: string };
  audience?: NotificationAudience;
  scope?: NotificationScope;
  expiresAt?: string;
  dedupeKey?: string;
}

export interface NotificationRecord {
  id: string;
  organizationId: string;
  userId: string | null;
  category: string;
  severity: NotificationSeverity;
  scope: NotificationScope;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  readAt: string | null;
  expiresAt: string | null;
  dedupeKey: string | null;
  action?: { label: string; path: string };
  audience?: NotificationAudience;
}
