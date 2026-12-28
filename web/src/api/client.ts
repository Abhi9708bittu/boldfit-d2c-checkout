import type { Order, PaymentIntent, Product } from './types';

// Dev-only hardcoded bearer token (auth-AWARE design, not an auth system).
// A real app would hold a session token here.
const BEARER = 'dev-customer-token';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${BEARER}`,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const code = body?.error?.code ?? 'ERROR';
    const message = body?.error?.message ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message);
  }
  return body as T;
}

export const api = {
  listProducts: () => req<{ products: Product[] }>('/api/products').then((r) => r.products),

  checkout: (body: { customerEmail: string; items: { sku: string; quantity: number }[] }, idempotencyKey: string) =>
    req<{ order: Order; paymentIntent: PaymentIntent; idempotentReplay?: boolean }>('/api/checkout', {
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify(body),
    }),

  listOrders: () => req<{ orders: Order[] }>('/api/orders').then((r) => r.orders),

  getOrder: (id: string) => req<{ order: Order }>(`/api/orders/${id}`).then((r) => r.order),

  pay: (paymentIntentId: string, outcome: 'success' | 'failure' | 'partial') =>
    req<{ order: Order; webhookStatus: number }>('/api/mock-provider/pay', {
      method: 'POST',
      body: JSON.stringify({ paymentIntentId, outcome }),
    }),

  retry: (paymentIntentId: string, body: { orderId: string; reason: string; approvedBy: string }) =>
    req<{ order: Order; paymentIntent: PaymentIntent }>(`/api/payments/${paymentIntentId}/retry`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export const formatINR = (minor: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(minor / 100);
