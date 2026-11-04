/**
 * Mock payment provider. Stands in for Stripe/Razorpay WITHOUT any live
 * credentials. Two responsibilities:
 *
 *  1. createPaymentIntent() — mint an intent the frontend would "pay" against.
 *  2. emitWebhook() — simulate the provider calling OUR webhook back over HTTP,
 *     signed with the shared HMAC secret. We make a real network call to our own
 *     /webhooks/payment so the whole signature + idempotency path is exercised
 *     exactly as it would be in production (not a shortcut that calls the handler
 *     directly in-process).
 */
import { config } from '../config';
import { newId } from '../lib/ids';
import { signPayload } from '../lib/hmac';
import type { Order, PaymentIntent, PaymentWebhookEvent, WebhookEventType } from '../types';
import { db } from '../store/db';

export function createPaymentIntent(order: Order): PaymentIntent {
  const intent: PaymentIntent = {
    id: newId('pi'),
    orderId: order.id,
    amountMinor: order.amountDueMinor,
    currency: order.currency,
    status: 'requires_payment',
    clientSecret: `${newId('secret')}`,
  };
  db.paymentIntents.set(intent.id, intent);
  return intent;
}

export type PayOutcome = 'success' | 'failure' | 'partial';

interface EmitResult {
  status: number;
  body: unknown;
  event: PaymentWebhookEvent;
}

/**
 * Build the provider event for an outcome, sign it, and POST it to our webhook.
 * `amountMinor` lets a partial capture send less than the amount due.
 */
export async function emitWebhook(
  intent: PaymentIntent,
  outcome: PayOutcome,
  opts: { eventId?: string; amountMinor?: number } = {},
): Promise<EmitResult> {
  const typeByOutcome: Record<PayOutcome, WebhookEventType> = {
    success: 'payment_succeeded',
    failure: 'payment_failed',
    partial: 'payment_partially_paid',
  };

  const amountMinor =
    outcome === 'partial'
      ? opts.amountMinor ?? Math.floor(intent.amountMinor / 2)
      : outcome === 'failure'
        ? 0
        : intent.amountMinor;

  const event: PaymentWebhookEvent = {
    id: opts.eventId ?? newId('evt'),
    type: typeByOutcome[outcome],
    createdAt: new Date().toISOString(),
    data: {
      paymentIntentId: intent.id,
      orderId: intent.orderId,
      amountMinor,
      currency: intent.currency,
      ...(outcome === 'failure' ? { failureReason: 'card_declined' } : {}),
    },
  };

  // Reflect provider-side intent status too (not strictly needed, but realistic).
  intent.status = outcome === 'success' ? 'succeeded' : outcome === 'partial' ? 'partially_paid' : 'failed';

  const rawBody = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signPayload(rawBody, config.webhookSecret, timestamp);

  const res = await fetch(`${config.selfBaseUrl}/webhooks/payment`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': signature },
    body: rawBody,
  });

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body, event };
}
