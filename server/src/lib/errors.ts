/** Typed application error carrying an HTTP status + stable machine code. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const Errors = {
  unauthorized: (msg = 'Missing or invalid bearer token') =>
    new ApiError(401, 'UNAUTHORIZED', msg),
  validation: (msg: string, details?: unknown) =>
    new ApiError(422, 'VALIDATION_ERROR', msg, details),
  notFound: (msg = 'Resource not found') => new ApiError(404, 'NOT_FOUND', msg),
  outOfStock: (sku: string, want: number, have: number) =>
    new ApiError(409, 'OUT_OF_STOCK', `Insufficient stock for ${sku}: requested ${want}, available ${have}`, {
      sku,
      requested: want,
      available: have,
    }),
  idempotencyConflict: () =>
    new ApiError(
      409,
      'IDEMPOTENCY_KEY_CONFLICT',
      'This Idempotency-Key was already used with a different request body',
    ),
  idempotencyRequired: () =>
    new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required for this mutation'),
  badSignature: (msg = 'Webhook signature verification failed') =>
    new ApiError(400, 'INVALID_SIGNATURE', msg),
  invalidTransition: (from: string, to: string) =>
    new ApiError(409, 'INVALID_STATE_TRANSITION', `Cannot move order from ${from} to ${to}`),
};
