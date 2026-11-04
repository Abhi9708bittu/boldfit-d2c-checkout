# Boldfit — D2C Checkout Slice

A minimal but honest direct-to-consumer checkout: catalog → cart → checkout → payment intent (mocked provider) → **HMAC-signed webhook** confirmation → customer order-status page. Built for the Boldfit SE–D2C take-home.

The interesting work is in the **backend correctness story** — idempotent checkout, a strict order state machine, and a webhook that survives bad signatures, replays, duplicates, and out-of-order delivery. The UI is deliberately lean but handles every loading / error / empty state.

```
React + TS (Vite)            Node + TS (Express)              Mock provider
┌────────────────┐  REST    ┌───────────────────────────┐   ┌──────────────┐
│ catalog / cart │ ───────▶ │ /api/*  (Bearer-auth)     │   │ signs events │
│ checkout       │          │  checkout → payment intent│──▶│ emitWebhook()│
│ order-status   │ ◀─ poll ─│ /webhooks/payment (HMAC)  │◀──│ POST signed  │
└────────────────┘          └───────────────────────────┘   └──────────────┘
```

The mock provider makes a **real signed HTTP call** back to `/webhooks/payment` — the confirmation path is never a backdoor that mutates the order directly.

---

## Run it

Prereqs: Node 18+ (works on 20/22/25). Two terminals.

```bash
# 1) install both packages
npm run install:all          # or: cd server && npm i ; cd ../web && npm i

# 2) backend  (http://localhost:4000)
npm run dev:server

# 3) frontend (http://localhost:5173)  — proxies /api + /webhooks to :4000
npm run dev:web
```

Open **http://localhost:5173**, add SKUs, check out, then complete / fail / partially-pay on the order page.

```bash
npm test                     # backend: 18 tests (idempotency, HMAC, replay, stock, state machine)
npm run build                # typecheck + build server and web
```

Config lives in `server/src/config.ts` (all env-overridable):
`API_BEARER_TOKEN` (default `dev-customer-token`), `WEBHOOK_SECRET`, `WEBHOOK_TOLERANCE_SECONDS` (default 300), `PORT` (default 4000).

---

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/products` | public | Catalog (5 SKUs) with availability |
| POST | `/api/checkout` | Bearer + `Idempotency-Key` | Create order, reserve stock, mint payment intent |
| GET | `/api/orders/:id` | Bearer | Order status + event timeline |
| POST | `/api/mock-provider/pay` | Bearer | Stand-in for the hosted pay page; fires a **signed** webhook |
| POST | `/webhooks/payment` | **HMAC** | Provider → us; confirms / fails / partially-pays an order |
| POST | `/api/payments/:intentId/retry` | Bearer | Retry a failed payment **with human approval** (bonus) |

**Webhook signature** (modelled on Stripe/Razorpay): header `X-Signature: t=<unix>,v1=<hmac_sha256(secret, "t.rawBody")>`. Binding the timestamp *into* the signature is what makes replay protection real — see `server/src/lib/hmac.ts`.

### Order state machine (`server/src/domain/orderStateMachine.ts`)

```
PENDING_PAYMENT ──payment_succeeded──▶ CONFIRMED        (commit stock)   ⟂ terminal
                ──payment_failed─────▶ PAYMENT_FAILED   (release stock)
                ──payment_partial────▶ PARTIALLY_PAID   (hold reservation)
PARTIALLY_PAID  ──payment_succeeded──▶ CONFIRMED
PAYMENT_FAILED  ──retry(approved)────▶ PENDING_PAYMENT  (re-reserve stock)
```

`CONFIRMED` and `CANCELLED` are terminal. Re-applying a transition that lands on the current state is an **idempotent no-op** — the single mechanism that makes a duplicated webhook harmless.

---

## Edge cases handled

| Edge case | Where | Behaviour |
|---|---|---|
| **Double-submit checkout** | `routes/checkout.ts` | Same `Idempotency-Key` + body → returns the original order (200), no second reservation. Different body → 409. |
| **Stock race / oversell** | `domain/stock.ts` | All-or-nothing reservation validated then committed in one synchronous pass (atomic in the event loop). Oversell → 409 `OUT_OF_STOCK`. |
| **Forged webhook** | `routes/webhooks.ts` → `lib/hmac.ts` | Constant-time HMAC compare; bad/missing signature → 400. |
| **Replay attack** | `lib/hmac.ts` | Timestamp outside the tolerance window → 400. |
| **Duplicate delivery** (at-least-once) | `routes/webhooks.ts` | Seen `event.id` → 200 no-op, no stock/amount change. |
| **Out-of-order events** | `orderStateMachine.ts` | Late `payment_failed` after `CONFIRMED` → acknowledged (200) and recorded as ignored, not applied. |
| **Partial payment** | state machine | Settles to `PARTIALLY_PAID` (non-terminal) for reconciliation rather than silently confirming. |
| **Failed payment + retry** | `routes/payments.ts` | Stock released; retry requires an approver and re-reserves before a new intent. |

---

## Design decisions

### Three tradeoffs (and the alternative I rejected)

1. **Idempotency key: client-supplied header, not a server-derived fingerprint.**
   I require an `Idempotency-Key` header on checkout and store `{key → requestHash → orderId}`. The alternative — hashing the cart contents server-side to dedupe — was rejected because two *intentionally* identical orders (buy one mat now, an identical one an hour later) would collapse into one. A client-owned key lets the client decide what "the same request" means, which is exactly the Stripe model and the correct boundary of responsibility.

2. **Webhook is the source of truth; the client never confirms its own order.**
   Payment success flows **only** through the signed `/webhooks/payment` path, even in the mock. The alternative — let the browser call "mark paid" after the provider redirects — was rejected because the client is untrusted and redirects get lost (closed tab, dead battery). Webhook-over-poll costs us an extra moving part and the signature plumbing, but it's the only design where an order can't be confirmed without the provider actually saying so. (The UI *polls* for display only, never to drive state.)

3. **In-memory store over a database.**
   State lives in typed `Map`s behind plain repository functions (`store/db.ts`). The brief explicitly warns against a "multi-service zoo", and the hard problems here — idempotency, transitions, reservation — are domain logic, not persistence. I rejected SQLite/Postgres for the timebox, but drew the seam so a real DB drops in: reservation is written as a validate-then-commit pass that maps directly onto a conditional `UPDATE ... WHERE reserved + qty <= stock` / `SELECT ... FOR UPDATE`.

### One failure mode beyond the happy path

**Duplicate + out-of-order webhook delivery.** Providers deliver *at least once*, sometimes out of order. Two defenses, in `server/src/routes/webhooks.ts`:
- **Dedupe by `event.id`** (`db.processedWebhookEvents`): a replayed delivery short-circuits to `200 {duplicate:true}` before any side effect — so stock is decremented exactly once (test: *"is idempotent on a replayed event id"*).
- **State-machine guard** (`applyTransition`): a late `payment_failed` arriving after `CONFIRMED` is authenticated and acknowledged (200) but recorded as `:ignored` rather than illegally transitioning a settled order (test: *"ignores an out-of-order event after a terminal state"*). We only 4xx when the request is unauthenticated or references an unknown order — never when it's a safe-to-drop duplicate, so the provider isn't driven into a retry storm.

### What I'd change after a first pass

- I folded "payment confirmed" directly into `CONFIRMED`; with more time I'd split **payment** state from **fulfilment** state (an order can be paid but not yet packed) instead of overloading one enum.
- Idempotency records never expire — fine in memory, a leak in a real store. I'd add a TTL and persist the stored *response*, not just the order id, so a replay returns a byte-identical body.
- The mock provider's self-call uses `fetch` to `localhost`; I'd make the webhook handler directly unit-testable as a pure function (it already is via supertest) and add provider **contract tests** around the signature format.

### Week 2, if this shipped to real shoppers

First priority is durability and money-safety: move orders/intents/idempotency into Postgres with the reservation enforced by a DB constraint (so correctness survives multiple server instances, which the event-loop-atomicity trick does not), and make the webhook handler transactional. Then real auth (session/JWT scoped so a customer can only read *their* orders — today a single bearer token can read any order), a reconciliation job that polls the provider for intents stuck in `PENDING_PAYMENT` past a deadline (belt-and-suspenders for a dropped webhook), dead-letter + alerting on webhook failures, and observability (structured logs + metrics on checkout→confirm funnel and payment failure rates). UI-side: address/shipping, inventory-aware cart revalidation at the confirm step, and graceful handling of the partial-payment reconciliation flow.

---

## Bonus — retry failed payment (agent-ready)

`docs/retry-payment.schema.json` is the JSON contract an internal agent/ops tool submits to `POST /api/payments/:intentId/retry`. It encodes a **mandatory human-approval step**: `approvedBy` is required or the retry is rejected (422). The endpoint only allows a retry out of `PAYMENT_FAILED`, re-reserves stock, and mints a fresh intent. Example payload is in the schema's `examples`.

---

## Project layout

```
server/  Express + TS API
  src/
    config.ts               env + dev secrets
    routes/                 catalog, checkout, orders, payments, webhooks
    domain/                 orderStateMachine, stock, mockProvider
    lib/                    hmac, auth, errors, idempotency hash, asyncHandler
    store/db.ts             in-memory repos + seed catalog
  test/                     vitest: 18 tests
web/     React + TS (Vite)
  src/
    pages/                  CatalogPage, CheckoutPage, OrderStatusPage
    components/ui.tsx        loading / error / empty / skeleton / status pill
    cart.tsx                 cart context (localStorage-backed)
    api/                     typed client + DTOs
docs/retry-payment.schema.json
```

Mock payments only — no live Razorpay/Stripe credentials anywhere.
