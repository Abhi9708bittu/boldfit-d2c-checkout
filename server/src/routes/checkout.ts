import { Router } from 'express';
import { requireBearer } from '../lib/auth';
import { Errors } from '../lib/errors';
import { hashBody } from '../lib/hash';
import { newId } from '../lib/ids';
import { reserveStock } from '../domain/stock';
import { createPaymentIntent } from '../domain/mockProvider';
import { db } from '../store/db';
import { config } from '../config';
import type { CheckoutRequest, Order, OrderItem } from '../types';

export const checkoutRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(body: unknown): CheckoutRequest {
  if (typeof body !== 'object' || body === null) throw Errors.validation('Request body must be a JSON object');
  const b = body as Record<string, unknown>;

  if (typeof b.customerEmail !== 'string' || !EMAIL_RE.test(b.customerEmail)) {
    throw Errors.validation('customerEmail must be a valid email address');
  }
  if (!Array.isArray(b.items) || b.items.length === 0) {
    throw Errors.validation('items must be a non-empty array');
  }

  const seen = new Set<string>();
  const items = b.items.map((raw, i) => {
    if (typeof raw !== 'object' || raw === null) throw Errors.validation(`items[${i}] must be an object`);
    const line = raw as Record<string, unknown>;
    if (typeof line.sku !== 'string' || !line.sku) throw Errors.validation(`items[${i}].sku is required`);
    if (seen.has(line.sku)) throw Errors.validation(`items[${i}].sku "${line.sku}" is duplicated; merge quantities`);
    seen.add(line.sku);
    if (typeof line.quantity !== 'number' || !Number.isInteger(line.quantity) || line.quantity < 1) {
      throw Errors.validation(`items[${i}].quantity must be a positive integer`);
    }
    if (line.quantity > 100) throw Errors.validation(`items[${i}].quantity exceeds per-line limit (100)`);
    return { sku: line.sku, quantity: line.quantity };
  });

  return { customerEmail: b.customerEmail, items };
}

function buildOrderItems(req: CheckoutRequest): { items: OrderItem[]; subtotal: number } {
  let subtotal = 0;
  const items: OrderItem[] = req.items.map((l) => {
    const product = db.products.get(l.sku);
    if (!product) throw Errors.notFound(`Unknown SKU ${l.sku}`);
    const lineTotal = product.priceMinor * l.quantity;
    subtotal += lineTotal;
    return {
      sku: product.id,
      name: product.name,
      unitPriceMinor: product.priceMinor,
      quantity: l.quantity,
      lineTotalMinor: lineTotal,
    };
  });
  return { items, subtotal };
}

/**
 * POST /api/checkout
 * Headers: Authorization: Bearer <token>, Idempotency-Key: <uuid>
 *
 * Idempotency is the crux here. A double-submit (impatient shopper, network
 * retry) MUST NOT create two orders or reserve stock twice. We key on the
 * client-supplied Idempotency-Key:
 *   - same key + same body  -> return the SAME order (200), no new side effects
 *   - same key + different body -> 409 (key reuse is a client bug)
 *   - new key -> create order, reserve stock, mint a payment intent (201)
 */
checkoutRouter.post('/checkout', requireBearer, (req, res) => {
  const idempotencyKey = req.header('idempotency-key');
  if (!idempotencyKey) throw Errors.idempotencyRequired();

  const parsed = validate(req.body);
  const requestHash = hashBody(parsed);

  // Replay of a prior successful checkout -> return the original order verbatim.
  const existing = db.idempotency.get(idempotencyKey);
  if (existing) {
    if (existing.requestHash !== requestHash) throw Errors.idempotencyConflict();
    const order = db.orders.get(existing.orderId)!;
    const paymentIntent = db.paymentIntents.get(order.paymentIntentId)!;
    return res.status(200).json({ order, paymentIntent, idempotentReplay: true });
  }

  const { items, subtotal } = buildOrderItems(parsed);

  // Reserve stock BEFORE we consider the order real. Throws 409 on oversell.
  reserveStock(items);

  const now = new Date().toISOString();
  const order: Order = {
    id: newId('ord'),
    status: 'PENDING_PAYMENT',
    customerEmail: parsed.customerEmail,
    currency: config.currency,
    items,
    subtotalMinor: subtotal,
    amountDueMinor: subtotal,
    amountPaidMinor: 0,
    paymentIntentId: '', // set below
    idempotencyKey,
    createdAt: now,
    updatedAt: now,
    events: [{ at: now, type: 'order_created', detail: 'checkout accepted; stock reserved' }],
  };

  const paymentIntent = createPaymentIntent(order);
  order.paymentIntentId = paymentIntent.id;

  db.orders.set(order.id, order);
  db.idempotency.set(idempotencyKey, { key: idempotencyKey, requestHash, orderId: order.id, createdAt: now });

  res.status(201).json({ order, paymentIntent });
});
