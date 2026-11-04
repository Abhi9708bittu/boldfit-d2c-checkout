import { Router } from 'express';
import { db } from '../store/db';
import { availableStock, type Product } from '../types';

export const catalogRouter = Router();

/** Public-facing product view: we expose availability, not internal reserved counts. */
function toDTO(p: Product) {
  return {
    sku: p.id,
    name: p.name,
    description: p.description,
    priceMinor: p.priceMinor,
    currency: p.currency,
    image: p.image,
    available: availableStock(p),
    inStock: availableStock(p) > 0,
  };
}

// GET /api/products — catalog of SKUs. No auth: browsing is public.
catalogRouter.get('/products', (_req, res) => {
  const products = [...db.products.values()].map(toDTO);
  res.json({ products });
});

// GET /api/products/:sku
catalogRouter.get('/products/:sku', (req, res) => {
  const p = db.products.get(req.params.sku);
  if (!p) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown SKU' } });
  res.json({ product: toDTO(p) });
});
