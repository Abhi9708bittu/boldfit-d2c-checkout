import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from './api/types';

export interface CartLine {
  sku: string;
  name: string;
  priceMinor: number;
  image: string;
  quantity: number;
  available: number;
}

interface CartState {
  lines: CartLine[];
  count: number;
  subtotalMinor: number;
  add: (p: Product) => void;
  setQty: (sku: string, qty: number) => void;
  remove: (sku: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartState | null>(null);
const KEY = 'boldfit.cart.v1';

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as CartLine[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(lines));
    } catch {
      /* ignore quota / private-mode errors */
    }
  }, [lines]);

  const value = useMemo<CartState>(() => {
    const clampQty = (qty: number, available: number) => Math.max(1, Math.min(qty, Math.max(1, available)));
    return {
      lines,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      subtotalMinor: lines.reduce((n, l) => n + l.priceMinor * l.quantity, 0),
      add: (p) =>
        setLines((prev) => {
          const existing = prev.find((l) => l.sku === p.sku);
          if (existing) {
            return prev.map((l) => (l.sku === p.sku ? { ...l, quantity: clampQty(l.quantity + 1, p.available) } : l));
          }
          return [...prev, { sku: p.sku, name: p.name, priceMinor: p.priceMinor, image: p.image, quantity: 1, available: p.available }];
        }),
      setQty: (sku, qty) =>
        setLines((prev) => prev.map((l) => (l.sku === sku ? { ...l, quantity: clampQty(qty, l.available) } : l))),
      remove: (sku) => setLines((prev) => prev.filter((l) => l.sku !== sku)),
      clear: () => setLines([]),
    };
  }, [lines]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
