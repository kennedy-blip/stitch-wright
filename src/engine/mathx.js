export class EngineError extends Error {
  constructor(code, message = code, details = {}) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    this.details = details;
  }
}

export const isInt = (value) => Number.isSafeInteger(value);

function requireDomain(a, b) {
  if (!isInt(a) || !isInt(b) || a < 0 || b <= 0) {
    throw new EngineError('MATH_DOMAIN', 'Integer division needs a dividend of 0 or more and a divisor above 0.');
  }
}

export function floorDiv(a, b) {
  requireDomain(a, b);
  return (a - (a % b)) / b;
}

export function ceilDiv(a, b) {
  requireDomain(a, b);
  const rest = a % b;
  return (a - rest) / b + (rest > 0 ? 1 : 0);
}

export function roundDiv(a, b) {
  requireDomain(a, b);
  return floorDiv(2 * a + b, 2 * b);
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
