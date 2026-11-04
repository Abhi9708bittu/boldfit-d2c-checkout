// Mirror of the server DTOs the UI consumes.
export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'PARTIALLY_PAID'
  | 'PAYMENT_FAILED'
  | 'CANCELLED';

export interface Product {
  sku: string;
  name: string;
  description: string;
  priceMinor: number;
  currency: 'INR';
  image: string;
  available: number;
  inStock: boolean;
}

export interface OrderItem {
  sku: string;
  name: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

export interface OrderEvent {
  at: string;
  type: string;
  detail?: string;
}

export interface Order {
  id: string;
  status: OrderStatus;
  customerEmail: string;
  currency: 'INR';
  items: OrderItem[];
  subtotalMinor: number;
  amountDueMinor: number;
  amountPaidMinor: number;
  paymentIntentId: string;
  createdAt: string;
  updatedAt: string;
  events: OrderEvent[];
}

export interface PaymentIntent {
  id: string;
  orderId: string;
  amountMinor: number;
  currency: 'INR';
  status: string;
  clientSecret: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
