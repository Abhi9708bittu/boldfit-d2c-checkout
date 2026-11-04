import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { Errors } from './errors';

/**
 * Auth-aware (not a full auth system): customer-facing mutations require a
 * bearer token. The webhook route is deliberately NOT behind this — an external
 * payment provider can't present our customer token. It authenticates with HMAC
 * instead. Two callers, two trust models: that distinction is the point.
 */
export function requireBearer(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token || token !== config.apiBearerToken) {
    throw Errors.unauthorized();
  }
  next();
}
