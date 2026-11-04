/**
 * Centralised config. Everything is env-overridable but has safe local defaults
 * so the project runs with zero setup. Secrets here are DEV-ONLY mocks.
 */
export const config = {
  port: Number(process.env.PORT ?? 4000),

  // Auth-aware design: customer APIs are gated by a hardcoded bearer token.
  // This stands in for a real session/JWT — we want auth-AWARE design, not an auth system.
  apiBearerToken: process.env.API_BEARER_TOKEN ?? 'dev-customer-token',

  // The payment provider and our webhook share this HMAC secret.
  // The provider signs, we verify. In prod this lives in a secrets manager.
  webhookSecret: process.env.WEBHOOK_SECRET ?? 'whsec_dev_boldfit_mock_secret',

  // Reject webhook deliveries whose timestamp is older than this (replay window).
  webhookToleranceSeconds: Number(process.env.WEBHOOK_TOLERANCE_SECONDS ?? 300),

  // Base URL the mock provider uses to call our own webhook back (simulating an external call).
  selfBaseUrl: process.env.SELF_BASE_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,

  currency: 'INR' as const,
};
