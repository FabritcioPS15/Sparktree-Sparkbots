import { Response } from 'express';

export class QuotaExceededError extends Error {
  constructor(public readonly metric: string) {
    super(`Límite de ${metric} excedido`);
  }
}

export function getQuotaMetric(error: any): string | null {
  if (error instanceof QuotaExceededError) return error.metric;
  if (error?.code !== 'P0004') return null;
  return error.message?.match(/LIMIT_EXCEEDED:(\w+)/)?.[1] || null;
}

export function sendQuotaError(res: Response, error: any): boolean {
  const metric = getQuotaMetric(error);
  if (!metric) return false;
  res.status(402).json({ error: `Límite de ${metric} excedido`, metric });
  return true;
}
