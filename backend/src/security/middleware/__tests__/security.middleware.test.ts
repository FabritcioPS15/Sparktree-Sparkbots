import { Request, Response, NextFunction } from 'express';
import { rateLimit } from '../security.middleware';

const makeReq = (ip = '127.0.0.1'): Request => ({ ip, socket: { remoteAddress: ip } } as unknown as Request);
const makeRes = () => {
  const res: any = {};
  res.setHeader = jest.fn();
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res as Response & { setHeader: jest.Mock; status: jest.Mock; json: jest.Mock };
};

describe('rateLimit middleware', () => {
  it('allows requests under the limit and sets headers', () => {
    const limiter = rateLimit(`test-${Date.now()}-a`, 60000, 3);
    const next = jest.fn() as NextFunction;
    const res = makeRes();
    limiter(makeReq('10.0.0.1'), res, next);
    expect(next).toHaveBeenCalled();
    expect(res.setHeader).toHaveBeenCalledWith('X-RateLimit-Limit', '3');
  });

  it('blocks with 429 once the limit is exceeded', () => {
    const scope = `test-${Date.now()}-b`;
    const limiter = rateLimit(scope, 60000, 2);
    const next = jest.fn() as NextFunction;
    const ip = '10.0.0.2';

    limiter(makeReq(ip), makeRes(), next);
    limiter(makeReq(ip), makeRes(), next);
    const res3 = makeRes();
    limiter(makeReq(ip), res3, next);

    expect(next).toHaveBeenCalledTimes(2);
    expect(res3.status).toHaveBeenCalledWith(429);
    expect(res3.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'Too many requests' }));
  });

  it('keeps separate buckets per scope (auth vs session)', () => {
    const suffix = `${Date.now()}-c`;
    const credentials = rateLimit(`cred-${suffix}`, 60000, 1);
    const session = rateLimit(`sess-${suffix}`, 60000, 1);
    const next = jest.fn() as NextFunction;
    const ip = '10.0.0.3';

    credentials(makeReq(ip), makeRes(), next);
    // Session bucket is independent: still allowed after credentials exhausted
    const resSession = makeRes();
    session(makeReq(ip), resSession, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(resSession.status).not.toHaveBeenCalledWith(429);
  });
});
