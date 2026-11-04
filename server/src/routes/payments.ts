import { Router } from 'express';
import { requireBearer } from '../lib/auth';
import { asyncHandler } from '../lib/asyncHandler';
import { Errors } from '../lib/errors';
import { emitWebhook, createPaymentIntent, type PayOutcome } from '../domain/mockProvider';
import { applyTransition } from '../domain/orderStateMachine';
import { reserveStock } from '../domain/stock';
import { db } from '../store/db';

export const paymentsRouter = Router();

const OUTCOMES: PayOutcome[] = ['success', 'failure', 'partial'];

/**
 * POST /api/mock-provider/pay
 * Body: { paymentIntentId, outcome: 'success'|'failure'|'partial', amountMinor? }
 *
 * This stands in for the shopper completing payment on the provider's hosted
 * page. It makes the mock provider emit a SIGNED webhook back to us — i.e. the
 * confirmation always flows through the real /webhooks/payment path, never a
 * backdoor. The frontend calls this to drive the demo.
 */
paymentsRouter.post('/mock-provider/pay', requireBearer, asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as { paymentIntentId?: unknown; outcome?: unknown; amountMinor?: unknown };
  if (typeof body.paymentIntentId !== 'string') throw Errors.validation('paymentIntentId is required');
  const outcome = body.outcome as PayOutcome;
  if (!OUTCOMES.includes(outcome)) throw Errors.validation(`outcome must be one of ${OUTCOMES.join(', ')}`);

  const intent = db.paymentIntents.get(body.paymentIntentId);
  if (!intent) throw Errors.notFound('Unknown payment intent');

  const amountMinor = typeof body.amountMinor === 'number' ? body.amountMinor : undefined;
  const result = await emitWebhook(intent, outcome, { amountMinor });

  const order = db.orders.get(intent.orderId);
  res.status(result.status === 200 ? 200 : 502).json({
    webhookStatus: result.status,
    webhookResponse: result.body,
    order,
  });
}));

/**
 * POST /api/payments/:intentId/retry  — the "retry failed payment" flow.
 * Body must satisfy docs/retry-payment.schema.json (the bonus): it carries a
 * human-approval record. We only allow a retry out of PAYMENT_FAILED, require an
 * approver, re-reserve stock, and mint a FRESH payment intent.
 */
paymentsRouter.post('/payments/:intentId/retry', requireBearer, (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  if (typeof b.reason !== 'string' || !b.reason.trim()) throw Errors.validation('reason is required');
  if (typeof b.approvedBy !== 'string' || !b.approvedBy.trim()) {
    throw Errors.validation('approvedBy is required — retries need explicit human approval');
  }

  const oldIntent = db.paymentIntents.get(req.params.intentId ?? '');
  if (!oldIntent) throw Errors.notFound('Unknown payment intent');
  const order = db.orders.get(oldIntent.orderId);
  if (!order) throw Errors.notFound('Order not found');
  if (b.orderId && b.orderId !== order.id) throw Errors.validation('orderId does not match the payment intent');

  if (order.status !== 'PAYMENT_FAILED') {
    throw Errors.invalidTransition(order.status, 'PENDING_PAYMENT');
  }

  // Re-reserve stock (it was released on failure), move back to PENDING_PAYMENT,
  // and issue a new intent for the next attempt.
  reserveStock(order.items);
  applyTransition(order, 'PENDING_PAYMENT', {
    type: 'payment_retry_approved',
    detail: `approvedBy=${b.approvedBy}; reason=${b.reason}`,
  });
  const newIntent = createPaymentIntent(order);
  order.paymentIntentId = newIntent.id;

  res.status(201).json({ order, paymentIntent: newIntent });
});
