/**
 * DTOs and domain types. Money is always an integer in MINOR units (paise)
 * to avoid floating-point rounding in financial math.
 */
export type Money = number; // integer paise
export type Currency = 'INR';

export interface Product {
  id: string; // SKU
  name: string;
  description: string;
  priceMinor: Money;
  currency: Currency;
  stock: number; // physical on-hand
  reserved: number; // held by in-flight (unpaid) orders
  image: string; // emoji stand-in for a product image
}

/** Stock a shopper can actually buy right now. */
export const availableStock = (p: Product): number => p.stock - p.reserved;

export type OrderStatus =
  | 'PENDING_PAYMENT' // checkout done, stock reserved, waiting for provider webhook
  | 'CONFIRMED' // payment_succeeded verified; stock committed
  | 'PARTIALLY_PAID' // provider captured less than amount due; needs follow-up
  | 'PAYMENT_FAILED' // payment_failed; stock released; retryable
  | 'CANCELLED'; // terminal

export interface OrderItem {
  sku: string;
  name: string;
  unitPriceMinor: Money;
  quantity: number;
  lineTotalMinor: Money;
}

export interface OrderEvent {
  at: string; // ISO
  type: string;
  detail?: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  customerEmail: string;
  currency: Currency;
  items: OrderItem[];
  subtotalMinor: Money;
  amountDueMinor: Money;
  amountPaidMinor: Money;
  paymentIntentId: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
  events: OrderEvent[]; // append-only audit trail of transitions
}

export type PaymentIntentStatus =
  | 'requires_payment'
  | 'succeeded'
  | 'partially_paid'
  | 'failed';

export interface PaymentIntent {
  id: string;
  orderId: string;
  amountMinor: Money;
  currency: Currency;
  status: PaymentIntentStatus;
  clientSecret: string; // what a frontend would use against the provider SDK
}

/** Shape the provider POSTs to POST /webhooks/payment (HMAC-signed). */
export type WebhookEventType =
  | 'payment_succeeded'
  | 'payment_failed'
  | 'payment_partially_paid';

export interface PaymentWebhookEvent {
  id: string; // unique event id — the dedupe key for replays
  type: WebhookEventType;
  createdAt: string;
  data: {
    paymentIntentId: string;
    orderId: string;
    amountMinor: Money;
    currency: Currency;
    failureReason?: string;
  };
}

// ---- API request DTOs ----
export interface CheckoutLineInput {
  sku: string;
  quantity: number;
}
export interface CheckoutRequest {
  customerEmail: string;
  items: CheckoutLineInput[];
}
