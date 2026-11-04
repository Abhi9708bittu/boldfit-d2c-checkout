import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { resetDb, db } from '../src/store/db';
import { signPayload } from '../src/lib/hmac';
import type { PaymentWebhookEvent } from '../src/types';

const app = createApp();
const AUTH = { Authorization: `Bearer ${config.apiBearerToken}` };

beforeEach(() => resetDb());

/** Post a correctly-signed webhook straight to the handler (bypasses the self-call fetch). */
function postWebhook(event: PaymentWebhookEvent, opts: { signature?: string } = {}) {
  const raw = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000);
  const signature = opts.signature ?? signPayload(raw, config.webhookSecret, ts);
  return request(app).post('/webhooks/payment').set('x-signature', signature).set('content-type', 'application/json').send(raw);
}

async function checkout(items: { sku: string; quantity: number }[], key: string) {
  return request(app)
    .post('/api/checkout')
    .set(AUTH)
    .set('Idempotency-Key', key)
    .send({ customerEmail: 'shopper@example.com', items });
}

describe('catalog', () => {
  it('lists the seeded SKUs with availability', async () => {
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(200);
    expect(res.body.products).toHaveLength(5);
    expect(res.body.products[0]).toHaveProperty('available');
  });
});

describe('auth-aware API', () => {
  it('rejects checkout without a bearer token', async () => {
    const res = await request(app).post('/api/checkout').set('Idempotency-Key', 'k1').send({});
    expect(res.status).toBe(401);
  });

  it('does NOT require a bearer token on the webhook (HMAC instead)', async () => {
    // No Authorization header; a valid signature is what authenticates it.
    const o = await checkout([{ sku: 'BF-SHAKER-500', quantity: 1 }], 'k-wh');
    const intentId = o.body.paymentIntent.id;
    const event: PaymentWebhookEvent = {
      id: 'evt_auth',
      type: 'payment_succeeded',
      createdAt: new Date().toISOString(),
      data: { paymentIntentId: intentId, orderId: o.body.order.id, amountMinor: o.body.order.amountDueMinor, currency: 'INR' },
    };
    const res = await postWebhook(event);
    expect(res.status).toBe(200);
  });
});

describe('checkout idempotency', () => {
  it('requires an Idempotency-Key', async () => {
    const res = await request(app).post('/api/checkout').set(AUTH).send({ customerEmail: 'a@b.com', items: [{ sku: 'BF-MAT-6MM', quantity: 1 }] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('creates an order and reserves stock', async () => {
    const before = (await request(app).get('/api/products/BF-MAT-6MM')).body.product.available;
    const res = await checkout([{ sku: 'BF-MAT-6MM', quantity: 2 }], 'k2');
    expect(res.status).toBe(201);
    expect(res.body.order.status).toBe('PENDING_PAYMENT');
    const after = (await request(app).get('/api/products/BF-MAT-6MM')).body.product.available;
    expect(after).toBe(before - 2);
  });

  it('returns the SAME order on a double-submit (same key + body)', async () => {
    const a = await checkout([{ sku: 'BF-MAT-6MM', quantity: 1 }], 'dup');
    const b = await checkout([{ sku: 'BF-MAT-6MM', quantity: 1 }], 'dup');
    expect(b.status).toBe(200);
    expect(b.body.idempotentReplay).toBe(true);
    expect(b.body.order.id).toBe(a.body.order.id);
    // Stock reserved only once.
    const avail = (await request(app).get('/api/products/BF-MAT-6MM')).body.product.available;
    expect(avail).toBe(15 - 1);
  });

  it('409s on same key with a different body', async () => {
    await checkout([{ sku: 'BF-MAT-6MM', quantity: 1 }], 'conflict');
    const res = await checkout([{ sku: 'BF-MAT-6MM', quantity: 2 }], 'conflict');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });
});

describe('stock edge cases', () => {
  it('rejects oversell with 409 OUT_OF_STOCK', async () => {
    // Gloves seeded at 3.
    const ok = await checkout([{ sku: 'BF-GLOVES-L', quantity: 3 }], 's1');
    expect(ok.status).toBe(201);
    const over = await checkout([{ sku: 'BF-GLOVES-L', quantity: 1 }], 's2');
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('OUT_OF_STOCK');
  });

  it('validates quantities', async () => {
    const res = await checkout([{ sku: 'BF-MAT-6MM', quantity: 0 }], 'v1');
    expect(res.status).toBe(422);
  });
});

describe('webhook signature + replay', () => {
  it('rejects a bad signature with 400', async () => {
    const o = await checkout([{ sku: 'BF-SHAKER-500', quantity: 1 }], 'w1');
    const event: PaymentWebhookEvent = {
      id: 'evt_bad', type: 'payment_succeeded', createdAt: new Date().toISOString(),
      data: { paymentIntentId: o.body.paymentIntent.id, orderId: o.body.order.id, amountMinor: o.body.order.amountDueMinor, currency: 'INR' },
    };
    const res = await postWebhook(event, { signature: 't=123,v1=deadbeef' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
  });

  it('confirms the order on payment_succeeded and commits stock', async () => {
    const o = await checkout([{ sku: 'BF-SHAKER-500', quantity: 2 }], 'w2');
    const event: PaymentWebhookEvent = {
      id: 'evt_ok', type: 'payment_succeeded', createdAt: new Date().toISOString(),
      data: { paymentIntentId: o.body.paymentIntent.id, orderId: o.body.order.id, amountMinor: o.body.order.amountDueMinor, currency: 'INR' },
    };
    const res = await postWebhook(event);
    expect(res.status).toBe(200);
    expect(res.body.orderStatus).toBe('CONFIRMED');
    const product = db.products.get('BF-SHAKER-500')!;
    expect(product.stock).toBe(23); // committed: 25 - 2
    expect(product.reserved).toBe(0); // reservation released into the commit
  });

  it('is idempotent on a replayed event id (no double effect)', async () => {
    const o = await checkout([{ sku: 'BF-SHAKER-500', quantity: 1 }], 'w3');
    const event: PaymentWebhookEvent = {
      id: 'evt_replay', type: 'payment_succeeded', createdAt: new Date().toISOString(),
      data: { paymentIntentId: o.body.paymentIntent.id, orderId: o.body.order.id, amountMinor: o.body.order.amountDueMinor, currency: 'INR' },
    };
    const first = await postWebhook(event);
    const second = await postWebhook(event);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    const product = db.products.get('BF-SHAKER-500')!;
    expect(product.stock).toBe(24); // decremented exactly once
  });

  it('ignores an out-of-order event after a terminal state', async () => {
    const o = await checkout([{ sku: 'BF-SHAKER-500', quantity: 1 }], 'w4');
    const base = { paymentIntentId: o.body.paymentIntent.id, orderId: o.body.order.id, amountMinor: o.body.order.amountDueMinor, currency: 'INR' as const };
    await postWebhook({ id: 'evt_s', type: 'payment_succeeded', createdAt: new Date().toISOString(), data: base });
    // A late failure for an already-confirmed order.
    const late = await postWebhook({ id: 'evt_late_fail', type: 'payment_failed', createdAt: new Date().toISOString(), data: base });
    expect(late.status).toBe(200);
    expect(late.body.ignored).toBe(true);
    const order = db.orders.get(o.body.order.id)!;
    expect(order.status).toBe('CONFIRMED');
  });
});

describe('retry failed payment (bonus flow)', () => {
  it('requires approvedBy, then re-opens the order', async () => {
    const o = await checkout([{ sku: 'BF-WHEY-1KG', quantity: 1 }], 'r1');
    const intentId = o.body.paymentIntent.id;
    await postWebhook({
      id: 'evt_fail', type: 'payment_failed', createdAt: new Date().toISOString(),
      data: { paymentIntentId: intentId, orderId: o.body.order.id, amountMinor: 0, currency: 'INR' },
    });

    // Missing approver -> rejected.
    const noApprover = await request(app).post(`/api/payments/${intentId}/retry`).set(AUTH).send({ reason: 'transient decline' });
    expect(noApprover.status).toBe(422);

    // With approver -> order back to PENDING_PAYMENT, fresh intent.
    const ok = await request(app).post(`/api/payments/${intentId}/retry`).set(AUTH).send({ orderId: o.body.order.id, reason: 'transient decline', approvedBy: 'ops@boldfit.in' });
    expect(ok.status).toBe(201);
    expect(ok.body.order.status).toBe('PENDING_PAYMENT');
    expect(ok.body.paymentIntent.id).not.toBe(intentId);
  });
});
