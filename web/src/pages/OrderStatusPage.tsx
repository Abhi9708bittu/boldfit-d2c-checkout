import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatINR } from '../api/client';
import type { Order } from '../api/types';
import { ErrorState, Spinner, StatusPill, EmptyState } from '../components/ui';

const LIVE_STATES = new Set<Order['status']>(['PENDING_PAYMENT', 'PARTIALLY_PAID']);

export function OrderStatusPage() {
  const { id = '' } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null); // which action is in flight
  const [actionErr, setActionErr] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const o = await api.getOrder(id);
      setOrder(o);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load order');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Poll while the order is still in a live (non-terminal) state.
  useEffect(() => {
    const clear = () => {
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
    };
    if (order && LIVE_STATES.has(order.status)) {
      clear();
      pollRef.current = setInterval(refresh, 2000);
    } else {
      clear();
    }
    return clear;
  }, [order, refresh]);

  const pay = async (outcome: 'success' | 'failure' | 'partial') => {
    if (!order) return;
    setAction(outcome);
    setActionErr(null);
    try {
      const res = await api.pay(order.paymentIntentId, outcome);
      setOrder(res.order);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : 'Payment simulation failed');
    } finally {
      setAction(null);
    }
  };

  if (loading) return <Spinner label="Loading your order…" />;
  if (error && !order) return <ErrorState message={error} onRetry={refresh} />;
  if (!order) return <EmptyState icon="🔍" title="Order not found" hint="We couldn't find that order." />;

  return (
    <section className="order">
      <Link to="/" className="backlink">
        ← Continue shopping
      </Link>

      <div className="order__head">
        <div>
          <h1>Order {order.id.slice(0, 12)}…</h1>
          <p className="muted">
            {order.customerEmail} · placed {new Date(order.createdAt).toLocaleString('en-IN')}
          </p>
        </div>
        <StatusPill status={order.status} />
      </div>

      <div className="order__grid">
        <div className="panel">
          <h2>Items</h2>
          <ul className="order__items">
            {order.items.map((it) => (
              <li key={it.sku}>
                <span className="order__name">
                  {it.name} <em>× {it.quantity}</em>
                </span>
                <span>{formatINR(it.lineTotalMinor)}</span>
              </li>
            ))}
          </ul>
          <div className="order__totals">
            <div>
              <span>Amount due</span>
              <strong>{formatINR(order.amountDueMinor)}</strong>
            </div>
            <div>
              <span>Amount paid</span>
              <strong>{formatINR(order.amountPaidMinor)}</strong>
            </div>
          </div>

          {/* State-driven action panels */}
          {order.status === 'PENDING_PAYMENT' && (
            <div className="paybox">
              <h3>Complete payment</h3>
              <p className="muted">
                Mock provider — pick an outcome. Each fires a <strong>signed webhook</strong> back to the server.
              </p>
              <div className="paybox__btns">
                <button className="btn btn--primary" disabled={!!action} onClick={() => pay('success')}>
                  {action === 'success' ? 'Processing…' : `Pay ${formatINR(order.amountDueMinor)}`}
                </button>
                <button className="btn btn--warn" disabled={!!action} onClick={() => pay('partial')}>
                  {action === 'partial' ? 'Processing…' : 'Simulate partial'}
                </button>
                <button className="btn btn--danger" disabled={!!action} onClick={() => pay('failure')}>
                  {action === 'failure' ? 'Processing…' : 'Simulate failure'}
                </button>
              </div>
              {actionErr && <ErrorState message={actionErr} />}
            </div>
          )}

          {order.status === 'PAYMENT_FAILED' && <RetryPanel order={order} onDone={setOrder} />}

          {order.status === 'PARTIALLY_PAID' && (
            <div className="paybox paybox--warn">
              <h3>Partial payment received</h3>
              <p className="muted">
                Captured {formatINR(order.amountPaidMinor)} of {formatINR(order.amountDueMinor)}. Needs reconciliation
                before fulfilment — left intentionally non-terminal.
              </p>
            </div>
          )}

          {order.status === 'CONFIRMED' && (
            <div className="paybox paybox--ok">
              <h3>🎉 Payment confirmed</h3>
              <p className="muted">Stock committed and the order is ready for fulfilment.</p>
            </div>
          )}
        </div>

        <aside className="panel">
          <h2>Timeline</h2>
          <ol className="timeline">
            {order.events.map((e, i) => (
              <li key={i}>
                <span className="timeline__dot" />
                <div>
                  <div className="timeline__type">{e.type}</div>
                  {e.detail && <div className="timeline__detail">{e.detail}</div>}
                  <time>{new Date(e.at).toLocaleTimeString('en-IN')}</time>
                </div>
              </li>
            ))}
          </ol>
          {LIVE_STATES.has(order.status) && (
            <div className="polling">
              <span className="dot-pulse" /> Live — polling for updates
            </div>
          )}
          <div className="idref">
            <span>Payment intent</span>
            <code>{order.paymentIntentId}</code>
          </div>
        </aside>
      </div>
    </section>
  );
}

function RetryPanel({ order, onDone }: { order: Order; onDone: (o: Order) => void }) {
  const [approvedBy, setApprovedBy] = useState('ops@boldfit.in');
  const [reason, setReason] = useState('Transient card decline — customer reconfirmed');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    if (!approvedBy.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.retry(order.paymentIntentId, { orderId: order.id, reason, approvedBy });
      onDone(res.order);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Retry failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="paybox paybox--fail">
      <h3>Payment failed — retry with approval</h3>
      <p className="muted">Stock was released. A retry requires an explicit human approver (see the bonus JSON schema).</p>
      <label className="field">
        <span>Approved by</span>
        <input value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} />
      </label>
      <label className="field">
        <span>Reason</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {err && <ErrorState message={err} />}
      <button className="btn btn--primary" disabled={busy || !approvedBy.trim()} onClick={submit}>
        {busy ? 'Re-opening…' : 'Approve & retry payment'}
      </button>
    </div>
  );
}
