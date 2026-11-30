import crypto from 'crypto';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { Request, Response } from 'express';

const SESSION_COOKIE = 'sparkbot_auth';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SESSION_ISSUER = 'sparktree';
const SESSION_AUDIENCE = 'sparktree-app';

interface SessionPayload extends JwtPayload {
  sub: string;
}

function getSessionSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET no está configurado');
  if (process.env.NODE_ENV === 'production' && secret.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción');
  }
  return secret;
}

export function createSessionToken(userId: string): string {
  return jwt.sign({ sub: userId }, getSessionSecret(), {
    expiresIn: SESSION_TTL_SECONDS,
    issuer: SESSION_ISSUER,
    audience: SESSION_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
}

export function verifySessionToken(token: string): SessionPayload {
  const payload = jwt.verify(token, getSessionSecret(), {
    issuer: SESSION_ISSUER,
    audience: SESSION_AUDIENCE,
  });
  if (typeof payload === 'string' || !payload.sub) {
    throw new Error('Sesión inválida');
  }
  return payload as SessionPayload;
}

export function setSessionCookie(res: Response, userId: string): void {
  res.cookie(SESSION_COOKIE, createSessionToken(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
}

export function getSessionToken(req: Request): string | null {
  const authorization = req.headers.authorization;
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim() || null;

  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const cookie = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return cookie ? decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1)) : null;
}
