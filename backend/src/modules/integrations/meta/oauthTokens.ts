import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

export type MetaPlatform = 'instagram' | 'facebook_messenger';

export interface MetaOAuthState {
  platform: MetaPlatform;
  userId: string;
  organizationId: string;
  expiresAt: number;
  nonce: string;
}

export interface MetaGrantPage {
  id: string;
  name: string;
  picture?: string;
  accessToken: string;
  instagramAccount?: {
    id: string;
    username?: string;
    name?: string;
    picture?: string;
  };
}

export interface MetaOAuthGrant {
  platform: MetaPlatform;
  userId: string;
  organizationId: string;
  pages: MetaGrantPage[];
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;
const GRANT_TTL_MS = 10 * 60 * 1000;

const getSecret = () => {
  const secret = process.env.META_OAUTH_TOKEN_SECRET || process.env.META_APP_SECRET;
  if (!secret) throw new Error('META_APP_SECRET no está configurado');
  return secret;
};

const safeEqual = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

export const createMetaOAuthState = (state: Omit<MetaOAuthState, 'expiresAt' | 'nonce'>) => {
  const payload: MetaOAuthState = {
    ...state,
    expiresAt: Date.now() + STATE_TTL_MS,
    nonce: randomBytes(18).toString('base64url'),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', getSecret()).update(body).digest('base64url');
  return `${body}.${signature}`;
};

export const readMetaOAuthState = (token: string): MetaOAuthState => {
  const [body, signature] = token.split('.');
  if (!body || !signature) throw new Error('Estado OAuth inválido');
  const expected = createHmac('sha256', getSecret()).update(body).digest('base64url');
  if (!safeEqual(signature, expected)) throw new Error('Estado OAuth inválido');

  const state = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as MetaOAuthState;
  if (!state.userId || !state.organizationId || !['instagram', 'facebook_messenger'].includes(state.platform)) {
    throw new Error('Estado OAuth inválido');
  }
  if (!Number.isFinite(state.expiresAt) || state.expiresAt < Date.now()) {
    throw new Error('La sesión de autorización expiró. Intenta conectarte nuevamente.');
  }
  return state;
};

const getEncryptionKey = () => createHash('sha256').update(`meta-oauth-grant:${getSecret()}`).digest();

export const createMetaGrantToken = (grant: Omit<MetaOAuthGrant, 'expiresAt'>) => {
  const payload: MetaOAuthGrant = { ...grant, expiresAt: Date.now() + GRANT_TTL_MS };
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map(value => value.toString('base64url')).join('.');
};

export const readMetaGrantToken = (token: string): MetaOAuthGrant => {
  const [ivValue, tagValue, encryptedValue] = token.split('.');
  if (!ivValue || !tagValue || !encryptedValue) throw new Error('Autorización inválida');

  const decipher = createDecipheriv('aes-256-gcm', getEncryptionKey(), Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  const grant = JSON.parse(decrypted) as MetaOAuthGrant;

  if (!grant.userId || !grant.organizationId || !Array.isArray(grant.pages) || !['instagram', 'facebook_messenger'].includes(grant.platform)) {
    throw new Error('Autorización inválida');
  }
  if (!Number.isFinite(grant.expiresAt) || grant.expiresAt < Date.now()) {
    throw new Error('La autorización expiró. Vuelve a conectar la cuenta con Facebook.');
  }
  return grant;
};
