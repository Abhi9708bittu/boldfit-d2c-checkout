import { useEffect, useState } from 'react';
import { api, formatINR } from '../api/client';
import type { Product } from '../api/types';
import { useCart } from '../cart';
import { ErrorState, SkeletonGrid, EmptyState } from '../components/ui';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; products: Product[] };

export function CatalogPage() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const cart = useCart();

  const fetchProducts = () => {
    setLoad({ state: 'loading' });
    api
      .listProducts()
      .then((products) => setLoad({ state: 'ready', products }))
      .catch((e) => setLoad({ state: 'error', message: e.message ?? 'Failed to load catalog' }));
  };

  useEffect(fetchProducts, []);

  return (
    <section>
      <div className="hero">
        <span className="hero__eyebrow">New season · Free shipping over ₹999</span>
        <h1>Gear built to outlast the grind.</h1>
        <p>Everyday essentials for training — picked, stocked, and ready to ship.</p>
      </div>

      {load.state === 'loading' && <SkeletonGrid count={5} />}

      {load.state === 'error' && <ErrorState message={load.message} onRetry={fetchProducts} />}

      {load.state === 'ready' && load.products.length === 0 && (
        <EmptyState icon="📦" title="No products yet" hint="The catalog is empty." />
      )}

      {load.state === 'ready' && load.products.length > 0 && (
        <div className="grid">
          {load.products.map((p) => {
            const inCart = cart.lines.find((l) => l.sku === p.sku)?.quantity ?? 0;
            const soldOut = !p.inStock;
            return (
              <article className={`card ${soldOut ? 'card--out' : ''}`} key={p.sku}>
                <div className="card__img">{p.image}</div>
                <div className="card__sku">{p.sku}</div>
                <h3 className="card__name">{p.name}</h3>
                <p className="card__desc">{p.description}</p>
                <div className="card__meta">
                  <span className="card__price">{formatINR(p.priceMinor)}</span>
                  {soldOut ? (
                    <span className="stock stock--out">Sold out</span>
                  ) : p.available <= 5 ? (
                    <span className="stock stock--low">Only {p.available} left</span>
                  ) : (
                    <span className="stock stock--ok">In stock</span>
                  )}
                </div>
                <button
                  className="btn btn--primary btn--block"
                  disabled={soldOut || inCart >= p.available}
                  onClick={() => cart.add(p)}
                >
                  {soldOut ? 'Unavailable' : inCart > 0 ? `In cart (${inCart}) · add more` : 'Add to cart'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
