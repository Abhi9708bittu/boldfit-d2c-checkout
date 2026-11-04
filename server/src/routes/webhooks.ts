import { Router, type Request } from 'express';
import { config } from '../config';
import { verifySignature } from '../lib/hmac';
import { applyTransition } from '../domain/orderStateMachine';
import { db } from '../store/db';
import type { OrderStatus, PaymentWebhookEvent } from '../types';

export const webhooksRouter = Router();

const TARGET_BY_TYPE: Record<PaymentWebhookEvent['type'], OrderStatus> = {
  payment_succeeded: 'CONFIRMED',
  payment_failed: 'PAYMENT_FAILED',
  payment_partially_paid: 'PARTIALLY_PAID',
};

/**
 * POST /webhooks/payment
 *
 * Trust model: NO bearer token (an external provider can't present one). Instead
 * we authenticate the request with an HMAC signature over the RAW body. The
 * order of checks is deliberate — each layer is a distinct failure mode the
 * brief asks us to handle:
 *
 *   1. Signature + timestamp  -> rejects forged bodies AND stale replays   (400)
 *   2. Event-id dedupe        -> rejects duplicate deliveries (at-least-once)(200 no-op)
 *   3. State machine          -> idempotent + rejects impossible transitions
 *
 * We respond 2xx for anything we've authenticated and accounted for (incl.
 * duplicates and out-of-order events) so the provider stops retrying; we only
 * 4xx when the request is unauthenticated or references an unknown order.
 */
webhooksRouter.post('/payment', (req: Request, res) => {
  const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body);

  // 1. Authenticate: HMAC signature + timestamp tolerance (replay protection).
  const verdict = verifySignature(
    rawBody,
    req.header('x-signature'),
    config.webhookSecret,
    config.webhookToleranceSeconds,
  );
  if (!verdict.ok) {
    return res.status(400).json({ error: { code: 'INVALID_SIGNATURE', reason: verdict.reason } });
  }

  const event = req.body as PaymentWebhookEvent;
  if (!event?.id || !event?.type || !event?.data?.orderId) {
    return res.status(400).json({ error: { code: 'MALFORMED_EVENT', message: 'Missing id/type/data.orderId' } });
  }

  // 2. Dedupe: at-least-once delivery means we WILL see repeats. Same event id
  //    that we've already processed -> acknowledge, do nothing.
  if (db.processedWebhookEvents.has(event.id)) {
    return res.status(200).json({ received: true, duplicate: true, eventId: event.id });
  }

  const order = db.orders.get(event.data.orderId);
  if (!order) {
    // Unknown order: surface it rather than silently swallow. Not marked processed.
    return res.status(404).json({ error: { code: 'ORDER_NOT_FOUND', orderId: event.data.orderId } });
  }

  // From here the event is authenticated + tied to a real order: record it as
  // processed so any later duplicate short-circuits at step 2.
  db.processedWebhookEvents.set(event.id, new Date().toISOString());

  const target = TARGET_BY_TYPE[event.type];
  if (!target) {
    order.events.push({ at: new Date().toISOString(), type: `${event.type}:ignored`, detail: 'unknown event type' });
    return res.status(200).json({ received: true, ignored: true });
  }

  const amountPaidMinor =
    event.type === 'payment_failed' ? 0 : event.data.amountMinor;

  try {
    applyTransition(order, target, {
      type: event.type,
      detail: `event ${event.id}`,
      amountPaidMinor,
    });
  } catch {
    // Out-of-order / impossible transition (e.g. a late failure after CONFIRMED).
    // We've authenticated + deduped it, so acknowledge and record it as ignored
    // rather than 4xx-ing the provider into a retry loop.
    order.events.push({
      at: new Date().toISOString(),
      type: `${event.type}:ignored`,
      detail: `order already ${order.status}`,
    });
    return res.status(200).json({ received: true, ignored: true, orderStatus: order.status });
  }

  return res.status(200).json({ received: true, orderId: order.id, orderStatus: order.status });
});
