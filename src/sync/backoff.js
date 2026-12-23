export const MAX_DELAY_MS = 900000;

export function retryAfterMs(header, now = Date.now()) {
  if (!header) return 0;
  const value = /^\d+$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - now;
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function retryDelay(attempts, { random = Math.random, retryAfter = 0 } = {}) {
  const jittered = Math.min(MAX_DELAY_MS, 2000 * 2 ** attempts) * (0.5 + random() * 0.5);
  return Math.max(retryAfter, Math.round(jittered));
}
