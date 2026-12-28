import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatINR } from '../api/client';
import type { Order } from '../api/types';
import { EmptyState, ErrorState, Spinner, StatusPill } from '../components/ui';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; orders: Order[] };

export function OrdersPage() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  const fetchOrders = () => {
    setLoad({ state: 'loading' });
    api
      .listOrders()
      .then((orders) => setLoad({ state: 'ready', orders }))
      .catch((e) => setLoad({ state: 'error', message: e?.message ?? 'Failed to load orders' }));
  };

  useEffect(fetchOrders, []);

  return (
    <section className="orders-page">
      <header className="page-head">
        <div>
          <h1>Order history</h1>
          <p className="muted">Every checkout, newest first.</p>
        </div>
        <button className="btn btn--ghost btn--sm" onClick={fetchOrders}>
          Refresh
        </button>
      </header>

      {load.state === 'loading' && <Spinner label="Loading orders…" />}

      {load.state === 'error' && <ErrorState message={load.message} onRetry={fetchOrders} />}

      {load.state === 'ready' && load.orders.length === 0 && (
        <EmptyState
          icon="🧾"
          title="No orders yet"
          hint="Checkouts will show up here once you place one."
          action={
            <Link to="/" className="btn btn--primary">
              Start shopping
            </Link>
          }
        />
      )}

      {load.state === 'ready' && load.orders.length > 0 && (
        <div className="otable">
          <div className="otable__head">
            <span>Order</span>
            <span>Placed</span>
            <span>Items</span>
            <span className="num">Total</span>
            <span>Status</span>
            <span />
          </div>
          {load.orders.map((o) => {
            const itemCount = o.items.reduce((n, it) => n + it.quantity, 0);
            const first = o.items[0]?.name ?? '—';
            const more = o.items.length > 1 ? ` +${o.items.length - 1} more` : '';
            return (
              <Link to={`/orders/${o.id}`} className="orow" key={o.id}>
                <span className="orow__id">
                  <code>{o.id}</code>
                  <small>{o.customerEmail}</small>
                </span>
                <span className="muted">
                  {new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  <small>
                    {' '}
                    {new Date(o.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                  </small>
                </span>
                <span className="orow__items">
                  {first}
                  {more} <em>· {itemCount} unit{itemCount === 1 ? '' : 's'}</em>
                </span>
                <span className="num orow__total">{formatINR(o.amountDueMinor)}</span>
                <span>
                  <StatusPill status={o.status} />
                </span>
                <span className="orow__chev">→</span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
