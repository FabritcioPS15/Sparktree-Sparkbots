import jwt from 'jsonwebtoken';
import { createSessionToken, verifySessionToken, setSessionCookie, clearSessionCookie } from '../session';

describe('auth session', () => {
  const previousSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret-with-at-least-32-characters';
  });

  afterAll(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  it('creates a signed token tied to a user', () => {
    const token = createSessionToken('user-123');
    expect(verifySessionToken(token).sub).toBe('user-123');
  });

  it('rejects tampered tokens', () => {
    const token = createSessionToken('user-123');
    expect(() => verifySessionToken(`${token}x`)).toThrow();
  });

  it('fails closed when JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;
    expect(() => createSessionToken('user-123')).toThrow('JWT_SECRET');
  });

  it('rejects tokens signed with a different issuer or audience', () => {
    const secret = process.env.JWT_SECRET!;
    const wrongIssuer = jwt.sign({ sub: 'u1' }, secret, {
      expiresIn: 60,
      issuer: 'otro-servicio',
      audience: 'sparktree-app',
    });
    const wrongAudience = jwt.sign({ sub: 'u1' }, secret, {
      expiresIn: 60,
      issuer: 'sparktree',
      audience: 'otra-app',
    });
    expect(() => verifySessionToken(wrongIssuer)).toThrow();
    expect(() => verifySessionToken(wrongAudience)).toThrow();
  });

  it('rejects expired tokens', async () => {
    const token = jwt.sign({ sub: 'u1' }, process.env.JWT_SECRET!, {
      expiresIn: 1,
      issuer: 'sparktree',
      audience: 'sparktree-app',
    });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(() => verifySessionToken(token)).toThrow();
  });

  it('sets the session cookie with httpOnly, sameSite and path', () => {
    const res: any = { cookie: jest.fn(), clearCookie: jest.fn() };
    setSessionCookie(res, 'user-123');
    expect(res.cookie).toHaveBeenCalledWith(
      'sparkbot_auth',
      expect.any(String),
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      })
    );
  });

  it('clears the session cookie with matching attributes', () => {
    const res: any = { cookie: jest.fn(), clearCookie: jest.fn() };
    clearSessionCookie(res);
    expect(res.clearCookie).toHaveBeenCalledWith(
      'sparkbot_auth',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' })
    );
  });
});
