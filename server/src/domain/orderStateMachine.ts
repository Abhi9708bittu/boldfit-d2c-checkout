/**
 * Order state machine. This is the heart of the correctness story: every order
 * mutation goes through applyTransition(), which (a) rejects illegal moves and
 * (b) is IDEMPOTENT — re-applying a transition that lands on the current state
 * is a safe no-op, which is exactly what lets a duplicate webhook be harmless.
 *
 *   PENDING_PAYMENT ─payment_succeeded──▶ CONFIRMED        (commit stock)
 *                   ─payment_failed─────▶ PAYMENT_FAILED   (release stock)
 *                   ─payment_partial────▶ PARTIALLY_PAID   (keep reservation)
 *                   ─cancel─────────────▶ CANCELLED        (release stock)
 *   PARTIALLY_PAID  ─payment_succeeded──▶ CONFIRMED        (commit stock)
 *   PAYMENT_FAILED  ─retry──────────────▶ PENDING_PAYMENT  (re-reserve; see retry flow)
 *
 * CONFIRMED and CANCELLED are terminal.
 */
import { Errors } from '../lib/errors';
import { commitStock, releaseStock } from './stock';
import type { Order, OrderStatus } from '../types';

const ALLOWED: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_FAILED', 'PARTIALLY_PAID', 'CANCELLED'],
  PARTIALLY_PAID: ['CONFIRMED', 'CANCELLED'],
  PAYMENT_FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
  CONFIRMED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return from === to || ALLOWED[from].includes(to);
}

export interface TransitionOptions {
  type: string; // event label for the audit trail
  detail?: string;
  amountPaidMinor?: number; // set when a payment event carries a captured amount
}

/**
 * Apply a transition with side effects on stock. Returns the (mutated) order.
 * Re-applying the same target state is treated as an idempotent no-op so that a
 * replayed/duplicated webhook does not double-commit stock or corrupt totals.
 */
export function applyTransition(order: Order, to: OrderStatus, opts: TransitionOptions): Order {
  const from = order.status;

  if (from === to) {
    // Idempotent: already here. Record that we saw a duplicate but change nothing material.
    order.events.push({ at: new Date().toISOString(), type: `${opts.type}:duplicate`, detail: 'no-op, already in target state' });
    return order;
  }

  if (!canTransition(from, to)) {
    throw Errors.invalidTransition(from, to);
  }

  // Side effects on the way INTO a state.
  if (to === 'CONFIRMED') commitStock(order.items);
  if (to === 'PAYMENT_FAILED' || to === 'CANCELLED') releaseStock(order.items);

  if (typeof opts.amountPaidMinor === 'number') {
    order.amountPaidMinor = opts.amountPaidMinor;
  }

  order.status = to;
  order.updatedAt = new Date().toISOString();
  order.events.push({ at: order.updatedAt, type: opts.type, detail: opts.detail ?? `${from} → ${to}` });
  return order;
}
