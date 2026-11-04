/**
 * In-memory store. Deliberately NOT a database: the brief warns against a
 * "multi-service zoo", and for a checkout slice the interesting correctness
 * problems (idempotency, state transitions, stock races) live in the domain
 * logic, not in the persistence layer. Repositories are plain functions so a
 * real DB (Postgres row locks / conditional UPDATEs) could drop in behind them.
 *
 * Node's single-threaded event loop gives us an important freebie: any sequence
 * of SYNCHRONOUS reads+writes here is atomic (no await in the middle = no
 * interleaving). We lean on that for stock reservation. See domain/stock.ts.
 */
import type { Order, PaymentIntent, Product } from '../types';

export interface IdempotencyRecord {
  key: string;
  requestHash: string; // to detect same key + different body
  orderId: string;
  createdAt: string;
}

interface DB {
  products: Map<string, Product>;
  orders: Map<string, Order>;
  paymentIntents: Map<string, PaymentIntent>;
  idempotency: Map<string, IdempotencyRecord>; // checkout idempotency keys
  processedWebhookEvents: Map<string, string>; // eventId -> processedAt (replay/dup dedupe)
}

function seedProducts(): Map<string, Product> {
  const list: Product[] = [
    {
      id: 'BF-SHAKER-500',
      name: 'Boldfit Steel Shaker 500ml',
      description: 'Leak-proof stainless steel shaker with blender ball.',
      priceMinor: 59900,
      currency: 'INR',
      stock: 25,
      reserved: 0,
      image: '🥤',
    },
    {
      id: 'BF-WHEY-1KG',
      name: 'Boldfit Whey Protein 1kg (Chocolate)',
      description: '24g protein per scoop, 30 servings, lab-tested.',
      priceMinor: 199900,
      currency: 'INR',
      stock: 8,
      reserved: 0,
      image: '🍫',
    },
    {
      id: 'BF-RESIST-BANDS',
      name: 'Boldfit Resistance Bands (Set of 5)',
      description: 'Latex loop bands, 5 resistance levels, with carry pouch.',
      priceMinor: 49900,
      currency: 'INR',
      stock: 40,
      reserved: 0,
      image: '🎯',
    },
    {
      id: 'BF-GLOVES-L',
      name: 'Boldfit Gym Gloves (Large)',
      description: 'Anti-slip padded grip gloves with wrist support.',
      priceMinor: 39900,
      currency: 'INR',
      stock: 3, // intentionally low to make the stock edge case easy to demo
      reserved: 0,
      image: '🧤',
    },
    {
      id: 'BF-MAT-6MM',
      name: 'Boldfit Yoga Mat 6mm',
      description: 'Anti-skid, extra-cushion TPE mat with strap.',
      priceMinor: 89900,
      currency: 'INR',
      stock: 15,
      reserved: 0,
      image: '🧘',
    },
  ];
  const map = new Map<string, Product>();
  for (const p of list) map.set(p.id, p);
  return map;
}

export const db: DB = {
  products: seedProducts(),
  orders: new Map(),
  paymentIntents: new Map(),
  idempotency: new Map(),
  processedWebhookEvents: new Map(),
};

/** Full reset — used by tests to isolate each case. */
export function resetDb(): void {
  db.products = seedProducts();
  db.orders = new Map();
  db.paymentIntents = new Map();
  db.idempotency = new Map();
  db.processedWebhookEvents = new Map();
}
