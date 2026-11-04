import { Router } from 'express';
import { requireBearer } from '../lib/auth';
import { Errors } from '../lib/errors';
import { db } from '../store/db';

export const ordersRouter = Router();

// GET /api/orders/:id — order status for the customer-facing status page.
// Bearer-gated: order detail is not public. (A real app would also scope to the
// authenticated customer; with a single hardcoded token we note that in the README.)
ordersRouter.get('/orders/:id', requireBearer, (req, res) => {
  const order = db.orders.get(req.params.id ?? '');
  if (!order) throw Errors.notFound('Order not found');
  res.json({ order });
});

// GET /api/orders — list (most recent first). Handy for the status page + demos.
ordersRouter.get('/orders', requireBearer, (_req, res) => {
  const orders = [...db.orders.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ orders });
});
