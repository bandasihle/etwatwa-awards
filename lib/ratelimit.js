// Per-instance sliding window limiter. On serverless each instance keeps its own window,
// so this is a first line of defence; the database unique constraint is the real guarantee.
import { HttpError } from './http.js';

const buckets = new Map();

export function limit(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) throw new HttpError(429, 'Too many attempts. Wait a minute and try again');
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 50000) for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > 3600000) buckets.delete(k);
}

export const resetLimits = () => buckets.clear();
