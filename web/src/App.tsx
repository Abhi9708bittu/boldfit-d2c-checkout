import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useCart } from './cart';
import { formatINR } from './api/client';
import { EmptyState } from './components/ui';

export function App() {
  const cart = useCart();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand" onClick={() => setOpen(false)}>
          <span className="brand__mark">BOLD</span>
          <span className="brand__rest">FIT</span>
          <span className="brand__tag">D2C Checkout</span>
        </Link>
        <button className="cart-btn" onClick={() => setOpen(true)} aria-label="Open cart">
          🛒 Cart
          {cart.count > 0 && <span className="cart-btn__badge">{cart.count}</span>}
        </button>
      </header>

      <main className="main">
        <Outlet />
      </main>

      <footer className="footer">
        Mock payments only · HMAC-signed webhooks · built for the Boldfit SE-D2C take-home
      </footer>

      {/* Cart drawer */}
      <div className={`drawer-overlay ${open ? 'is-open' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`drawer ${open ? 'is-open' : ''}`} aria-hidden={!open}>
        <div className="drawer__head">
          <h2>Your cart</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close cart">
            ✕
          </button>
        </div>

        {cart.lines.length === 0 ? (
          <EmptyState icon="🛒" title="Your cart is empty" hint="Add a few Boldfit SKUs to get started." />
        ) : (
          <>
            <ul className="drawer__lines">
              {cart.lines.map((l) => (
                <li className="cline" key={l.sku}>
                  <div className="cline__img">{l.image}</div>
                  <div className="cline__body">
                    <div className="cline__name">{l.name}</div>
                    <div className="cline__price">{formatINR(l.priceMinor)}</div>
                    <div className="stepper">
                      <button onClick={() => cart.setQty(l.sku, l.quantity - 1)} aria-label="Decrease">−</button>
                      <span>{l.quantity}</span>
                      <button onClick={() => cart.setQty(l.sku, l.quantity + 1)} aria-label="Increase" disabled={l.quantity >= l.available}>
                        +
                      </button>
                    </div>
                    {l.quantity >= l.available && <div className="cline__max">Max available: {l.available}</div>}
                  </div>
                  <button className="cline__remove" onClick={() => cart.remove(l.sku)} aria-label="Remove">
                    🗑
                  </button>
                </li>
              ))}
            </ul>

            <div className="drawer__foot">
              <div className="subtotal">
                <span>Subtotal</span>
                <strong>{formatINR(cart.subtotalMinor)}</strong>
              </div>
              <button
                className="btn btn--primary btn--block"
                onClick={() => {
                  setOpen(false);
                  navigate('/checkout');
                }}
              >
                Checkout →
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
