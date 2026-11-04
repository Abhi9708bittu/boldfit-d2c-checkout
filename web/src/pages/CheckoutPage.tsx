import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatINR } from '../api/client';
import { useCart } from '../cart';
import { EmptyState, ErrorState } from '../components/ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CheckoutPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const [email, setEmail] = useState('shopper@example.com');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // One idempotency key per checkout attempt. Reused on retry so a flaky network
  // or an impatient double-click can't create two orders — the server returns the
  // original order for the same key + body.
  const [idemKey] = useState(() => crypto.randomUUID());

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon="🛒"
        title="Nothing to check out"
        hint="Your cart is empty."
        action={
          <Link to="/" className="btn btn--primary">
            Browse products
          </Link>
        }
      />
    );
  }

  const emailValid = EMAIL_RE.test(email);

  const placeOrder = async () => {
    if (!emailValid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const { order } = await api.checkout(
        { customerEmail: email, items: cart.lines.map((l) => ({ sku: l.sku, quantity: l.quantity })) },
        idemKey,
      );
      cart.clear();
      navigate(`/orders/${order.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed');
      setSubmitting(false);
    }
  };

  return (
    <section className="checkout">
      <h1>Checkout</h1>

      <div className="checkout__grid">
        <div className="panel">
          <h2>Contact</h2>
          <label className="field">
            <span>Email for order updates</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={!emailValid && email ? 'invalid' : ''}
              placeholder="you@example.com"
            />
            {!emailValid && email && <small className="field__err">Enter a valid email address</small>}
          </label>

          {error && <ErrorState message={error} onRetry={placeOrder} />}

          <button className="btn btn--primary btn--block btn--lg" disabled={!emailValid || submitting} onClick={placeOrder}>
            {submitting ? 'Placing order…' : `Place order · ${formatINR(cart.subtotalMinor)}`}
          </button>
          <p className="fineprint">
            A payment intent is created against the mock provider. You complete (or fail) the payment on the next
            screen, and a signed webhook confirms the order.
          </p>
        </div>

        <aside className="panel summary">
          <h2>Order summary</h2>
          <ul className="summary__lines">
            {cart.lines.map((l) => (
              <li key={l.sku}>
                <span className="summary__emoji">{l.image}</span>
                <span className="summary__name">
                  {l.name} <em>× {l.quantity}</em>
                </span>
                <span className="summary__amt">{formatINR(l.priceMinor * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="summary__total">
            <span>Total</span>
            <strong>{formatINR(cart.subtotalMinor)}</strong>
          </div>
        </aside>
      </div>
    </section>
  );
}
