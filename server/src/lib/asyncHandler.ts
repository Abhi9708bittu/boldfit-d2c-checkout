import type { NextFunction, Request, Response } from 'express';

/**
 * Express 4 does not forward errors thrown from async handlers to the error
 * middleware. Wrap async handlers so their rejections reach next(err).
 */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
