/**
 * Security Middleware
 * Express middleware for security features
 */

import { Request, Response, NextFunction } from 'express';
import { RateLimiterService } from '../rate-limiter.service';
import { RateLimitConfig } from '../types/security.types';

const rateLimiter = new RateLimiterService();

/**
 * Rate limiting middleware
 *
 * `scope` keeps each limiter in its own bucket. Without it, the global, api
 * and auth limiters share one counter per IP and a page load full of API calls
 * burns the auth budget before the user ever submits the login form.
 */
export const rateLimit = (scope: string, windowMs: number = 60000, maxRequests: number = 100) => {
  return (req: Request, res: Response, next: NextFunction) => {
    // Requires `app.set('trust proxy', 1)`, otherwise req.ip is the reverse
    // proxy's container IP and every user shares a single bucket.
    const identifier = req.ip || req.socket.remoteAddress || 'unknown';
    const result = rateLimiter.checkLimit(identifier, {
      scope,
      windowMs,
      maxRequests,
    });

    res.setHeader('X-RateLimit-Limit', result.limit.toString());
    res.setHeader('X-RateLimit-Remaining', result.remaining.toString());
    res.setHeader('X-RateLimit-Reset', result.resetTime.toISOString());

    if (!result.success) {
      const retryAfter = Math.max(1, Math.ceil((result.resetTime.getTime() - Date.now()) / 1000));
      res.setHeader('Retry-After', retryAfter.toString());
      return res.status(429).json({
        error: 'Too many requests',
        limit: result.limit,
        remaining: result.remaining,
        resetAt: result.resetTime,
        retryAfter,
      });
    }

    next();
  };
};

/**
 * Strict rate limiting for credential endpoints (login, register, password
 * recovery). 30 attempts per 15 minutes per IP: enough for typos and shared
 * office NATs, low enough to throttle credential stuffing.
 * Applied per-route inside auth.routes.ts — NOT on the whole /api/auth mount,
 * so session reads (/me, /organizations) do not share this budget.
 */
export const authRateLimit = rateLimit('auth-credentials', 15 * 60 * 1000, 30);

/**
 * Session endpoints (/auth/me, /auth/organizations, /auth/organizations/select,
 * /auth/logout). These are hit on every app bootstrap and org switch, so they
 * get their own generous bucket instead of the credential one.
 */
export const authSessionRateLimit = rateLimit('auth-session', 15 * 60 * 1000, 600);

/**
 * API rate limiting
 */
export const apiRateLimit = rateLimit(
  'api',
  60 * 1000,
  process.env.NODE_ENV === 'production' ? 1200 : 5000
); // 1200 req/min in prod, 5000 in dev

/**
 * Global rate limiting (webhooks and other public routes)
 */
export const globalRateLimit = rateLimit(
  'global',
  60 * 1000,
  process.env.NODE_ENV === 'production' ? 3000 : 10000
); // 3000 req/min in prod, 10000 in dev

/**
 * Security headers middleware
 */
export const securityHeaders = (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.removeHeader('X-Powered-By');
  next();
};

/**
 * CORS middleware
 */
export const cors = (origin: string | string[] = '*') => {
  return (req: Request, res: Response, next: NextFunction) => {
    const allowedOrigins = Array.isArray(origin) ? origin : [origin];
    const requestOrigin = req.headers.origin;

    if (allowedOrigins.includes('*') || (requestOrigin && allowedOrigins.includes(requestOrigin))) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin || '*');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Tenant-ID');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }

    next();
  };
};

/**
 * Request ID middleware
 */
export const requestId = (req: Request, res: Response, next: NextFunction) => {
  const requestId = req.headers['x-request-id'] as string || `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  (req as any).id = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
};

/**
 * Request logging middleware
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - startTime;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} - ${res.statusCode} - ${duration}ms`);
  });

  next();
};
