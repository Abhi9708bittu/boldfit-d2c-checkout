import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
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
        <div className="topbar__inner">
          <Link to="/" className="brand" onClick={() => setOpen(false)}>
            BOLD<span>FIT</span>
          </Link>

          <nav className="nav">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'nav__link is-active' : 'nav__link')}>
              Shop
            </NavLink>
            <NavLink to="/orders" className={({ isActive }) => (isActive ? 'nav__link is-active' : 'nav__link')}>
              Orders
            </NavLink>
          </nav>

          <button className="cart-btn" onClick={() => setOpen(true)} aria-label="Open cart">
            Cart
            {cart.count > 0 && <span className="cart-btn__badge">{cart.count}</span>}
          </button>
        </div>
      </header>

      <main className="main">
        <Outlet />
      </main>

      <footer className="footer">
        <span className="footer__brand">BOLDFIT</span>
        <span>© {new Date().getFullYear()}</span>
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
          <EmptyState icon="🛍" title="Your cart is empty" hint="Add a few items to get started." />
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
                      <button onClick={() => cart.setQty(l.sku, l.quantity - 1)} aria-label="Decrease">
                        −
                      </button>
                      <span>{l.quantity}</span>
                      <button
                        onClick={() => cart.setQty(l.sku, l.quantity + 1)}
                        aria-label="Increase"
                        disabled={l.quantity >= l.available}
                      >
                        +
                      </button>
                    </div>
                    {l.quantity >= l.available && <div className="cline__max">Max available: {l.available}</div>}
                  </div>
                  <button className="cline__remove" onClick={() => cart.remove(l.sku)} aria-label="Remove">
                    ✕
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
                className="btn btn--primary btn--block btn--lg"
                onClick={() => {
                  setOpen(false);
                  navigate('/checkout');
                }}
              >
                Checkout
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
