import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Signature scheme (modelled on Stripe/Razorpay):
 *   signed_payload = `${timestamp}.${rawBody}`
 *   signature      = hex( HMAC_SHA256(secret, signed_payload) )
 *   header         = `t=<timestamp>,v1=<signature>`
 *
 * Binding the timestamp INTO the signature is what makes replay protection real:
 * an attacker can't reuse a captured body under a fresh timestamp without the secret.
 */
export function signPayload(rawBody: string, secret: string, timestamp: number): string {
  const mac = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${mac}`;
}

interface ParsedSig {
  timestamp: number;
  v1: string;
}

function parseHeader(header: string): ParsedSig | null {
  const parts = header.split(',').map((s) => s.trim());
  let timestamp: number | undefined;
  let v1: string | undefined;
  for (const part of parts) {
    const [k, v] = part.split('=');
    if (k === 't' && v) timestamp = Number(v);
    if (k === 'v1' && v) v1 = v;
  }
  if (timestamp === undefined || Number.isNaN(timestamp) || !v1) return null;
  return { timestamp, v1 };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: 'malformed_header' | 'timestamp_out_of_tolerance' | 'signature_mismatch' };

/**
 * Verify a webhook signature against the raw request bytes.
 * `toleranceSeconds` rejects stale deliveries (replay window).
 */
export function verifySignature(
  rawBody: string,
  header: string | undefined,
  secret: string,
  toleranceSeconds: number,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): VerifyResult {
  if (!header) return { ok: false, reason: 'malformed_header' };
  const parsed = parseHeader(header);
  if (!parsed) return { ok: false, reason: 'malformed_header' };

  if (Math.abs(nowSeconds - parsed.timestamp) > toleranceSeconds) {
    return { ok: false, reason: 'timestamp_out_of_tolerance' };
  }

  const expected = createHmac('sha256', secret)
    .update(`${parsed.timestamp}.${rawBody}`)
    .digest('hex');

  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(parsed.v1, 'hex');
  // Constant-time compare; length check first because timingSafeEqual throws on mismatch.
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'signature_mismatch' };
  }
  return { ok: true };
}
