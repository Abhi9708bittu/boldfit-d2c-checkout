import type { ReactNode } from 'react';
import type { OrderStatus } from '../api/types';

/** Full-width error banner with an optional retry. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner banner--error" role="alert">
      <span>⚠️ {message}</span>
      {onRetry && (
        <button className="btn btn--ghost btn--sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Centered empty state. */
export function EmptyState({ icon, title, hint, action }: { icon: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  );
}

/** Skeleton card grid shown while the catalog loads. */
export function SkeletonGrid({ count = 5 }: { count?: number }) {
  return (
    <div className="grid" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }).map((_, i) => (
        <div className="card skeleton-card" key={i}>
          <div className="skeleton skeleton--img" />
          <div className="skeleton skeleton--line" />
          <div className="skeleton skeleton--line short" />
          <div className="skeleton skeleton--btn" />
        </div>
      ))}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-wrap">
      <div className="spinner" />
      {label && <span>{label}</span>}
    </div>
  );
}

const STATUS_META: Record<OrderStatus, { label: string; cls: string }> = {
  PENDING_PAYMENT: { label: 'Awaiting payment', cls: 'pill--pending' },
  CONFIRMED: { label: 'Confirmed', cls: 'pill--ok' },
  PARTIALLY_PAID: { label: 'Partially paid', cls: 'pill--warn' },
  PAYMENT_FAILED: { label: 'Payment failed', cls: 'pill--fail' },
  CANCELLED: { label: 'Cancelled', cls: 'pill--muted' },
};

export function StatusPill({ status }: { status: OrderStatus }) {
  const m = STATUS_META[status];
  return <span className={`pill ${m.cls}`}>{m.label}</span>;
}
