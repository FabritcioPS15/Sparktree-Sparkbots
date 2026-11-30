import { createSessionToken, verifySessionToken } from '../session';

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
});
