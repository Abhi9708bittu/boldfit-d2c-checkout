import { Router } from 'express';
import { db } from '../store/db';

/**
 * DEV-ONLY window into the in-memory store. This project has no database — state
 * lives in Maps in this process. This endpoint dumps the whole thing as JSON so
 * you can "see the DB" in a browser. Never mounted in production.
 */
export const debugRouter = Router();

debugRouter.get('/db', (_req, res) => {
  res.json({
    note: 'In-memory store (resets when the server restarts). Not available in production.',
    counts: {
      products: db.products.size,
      orders: db.orders.size,
      paymentIntents: db.paymentIntents.size,
      idempotencyKeys: db.idempotency.size,
      processedWebhookEvents: db.processedWebhookEvents.size,
    },
    products: [...db.products.values()],
    orders: [...db.orders.values()],
    paymentIntents: [...db.paymentIntents.values()],
    idempotencyKeys: [...db.idempotency.values()],
    processedWebhookEvents: [...db.processedWebhookEvents.entries()].map(([eventId, processedAt]) => ({
      eventId,
      processedAt,
    })),
  });
});
