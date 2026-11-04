/**
 * Stock lifecycle. Three operations, each atomic within the event loop because
 * they contain NO awaits:
 *
 *   reserve()  at checkout   — hold units so two shoppers can't buy the last one
 *   commit()   on CONFIRMED  — convert a hold into a real stock decrement
 *   release()  on FAIL/CANCEL— give the hold back to the shelf
 *
 * Invariant: available = stock - reserved, and 0 <= reserved <= stock.
 */
import { Errors } from '../lib/errors';
import { db } from '../store/db';
import { availableStock, type OrderItem } from '../types';

/**
 * Reserve every line or none (all-or-nothing). We validate the whole basket
 * first, then mutate, so a failure on line 3 doesn't leave lines 1–2 half-reserved.
 */
export function reserveStock(items: OrderItem[]): void {
  for (const item of items) {
    const product = db.products.get(item.sku);
    if (!product) throw Errors.notFound(`Unknown SKU ${item.sku}`);
    const avail = availableStock(product);
    if (avail < item.quantity) throw Errors.outOfStock(item.sku, item.quantity, avail);
  }
  // Second pass mutates only after the whole basket passed validation.
  for (const item of items) {
    const product = db.products.get(item.sku)!;
    product.reserved += item.quantity;
  }
}

export function commitStock(items: OrderItem[]): void {
  for (const item of items) {
    const product = db.products.get(item.sku);
    if (!product) continue;
    product.reserved = Math.max(0, product.reserved - item.quantity);
    product.stock = Math.max(0, product.stock - item.quantity);
  }
}

export function releaseStock(items: OrderItem[]): void {
  for (const item of items) {
    const product = db.products.get(item.sku);
    if (!product) continue;
    product.reserved = Math.max(0, product.reserved - item.quantity);
  }
}
