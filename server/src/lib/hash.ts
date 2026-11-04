import { createHash } from 'node:crypto';

/** Stable hash of a request body so we can detect "same Idempotency-Key, different payload". */
export function hashBody(body: unknown): string {
  return createHash('sha256').update(JSON.stringify(body ?? null)).digest('hex');
}
