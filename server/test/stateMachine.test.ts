import { describe, it, expect } from 'vitest';
import { canTransition, applyTransition } from '../src/domain/orderStateMachine';
import type { Order } from '../src/types';

function makeOrder(): Order {
  const now = new Date().toISOString();
  return {
    id: 'ord_test', status: 'PENDING_PAYMENT', customerEmail: 'a@b.com', currency: 'INR',
    items: [], subtotalMinor: 1000, amountDueMinor: 1000, amountPaidMinor: 0,
    paymentIntentId: 'pi_x', idempotencyKey: 'k', createdAt: now, updatedAt: now, events: [],
  };
}

describe('order state machine', () => {
  it('allows the legal transitions', () => {
    expect(canTransition('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(canTransition('PENDING_PAYMENT', 'PAYMENT_FAILED')).toBe(true);
    expect(canTransition('PAYMENT_FAILED', 'PENDING_PAYMENT')).toBe(true);
  });

  it('forbids illegal transitions', () => {
    expect(canTransition('CONFIRMED', 'PAYMENT_FAILED')).toBe(false);
    expect(canTransition('CANCELLED', 'CONFIRMED')).toBe(false);
  });

  it('treats a same-state transition as an idempotent no-op', () => {
    const o = makeOrder();
    applyTransition(o, 'CONFIRMED', { type: 'payment_succeeded', amountPaidMinor: 1000 });
    const paidAfterFirst = o.amountPaidMinor;
    applyTransition(o, 'CONFIRMED', { type: 'payment_succeeded', amountPaidMinor: 1000 });
    expect(o.status).toBe('CONFIRMED');
    expect(o.amountPaidMinor).toBe(paidAfterFirst); // unchanged
  });

  it('throws on an impossible transition', () => {
    const o = makeOrder();
    applyTransition(o, 'CONFIRMED', { type: 'payment_succeeded' });
    expect(() => applyTransition(o, 'PAYMENT_FAILED', { type: 'payment_failed' })).toThrow();
  });
});
