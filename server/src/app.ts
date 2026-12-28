import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { ApiError } from './lib/errors';
import { catalogRouter } from './routes/catalog';
import { debugRouter } from './routes/debug';
import { checkoutRouter } from './routes/checkout';
import { ordersRouter } from './routes/orders';
import { paymentsRouter } from './routes/payments';
import { webhooksRouter } from './routes/webhooks';

export function createApp() {
  const app = express();
  app.use(cors());

  // Capture the RAW request bytes alongside the parsed JSON. The webhook handler
  // must verify the HMAC over exactly what was sent — re-serializing req.body
  // could change key order/whitespace and break the signature.
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );

  app.get('/health', (_req, res) => res.json({ ok: true }));

  // Provider → us. Signature-authenticated, no bearer.
  app.use('/webhooks', webhooksRouter);

  // Dev-only: inspect the in-memory store from a browser.
  if (process.env.NODE_ENV !== 'production') {
    app.use('/api/_debug', debugRouter);
  }

  // Customer-facing API.
  app.use('/api', catalogRouter);
  app.use('/api', checkoutRouter);
  app.use('/api', ordersRouter);
  app.use('/api', paymentsRouter);

  // 404 for anything else.
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  // Central error handler — turns thrown ApiError/JSON-parse errors into clean DTOs.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
    }
    // eslint-disable-next-line no-console
    console.error('Unhandled error:', err);
    return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
  });

  return app;
}
