// Paid votes: bundles, limits and payment references. Prices live only on the server;
// the browser sends a bundle key and never an amount.
import crypto from 'node:crypto';

export const BUNDLES = {
  b5: { cents: 1000, votes: 5 },
  b12: { cents: 2000, votes: 12 },
  b35: { cents: 5000, votes: 35 },
};

export const DAILY_CAP = 100;      // paid votes per voter, per category, per SAST day (pending + approved)
export const MAX_PENDING = 3;      // unpaid orders a voter can have waiting at once

export const bundleList = () => Object.entries(BUNDLES).map(([key, b]) => ({ key, rand: b.cents / 100, votes: b.votes }));

// No 0/O, 1/I/L: the voter types this into a banking app, so it must be hard to mistype.
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function makeRef() {
  const bytes = crypto.randomBytes(6);
  let s = '';
  for (const b of bytes) s += ALPHA[b % ALPHA.length];
  return `ET${s}`;
}

export const normRef = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

// Paid voting is live only when an admin switched it on, the ShapID is set and voting is open.
export function paidState(s, voting) {
  const enabled = s.paid_mode === 'on' && Boolean(s.payshap_id) && voting.open;
  return {
    enabled,
    payshapId: enabled ? s.payshap_id : '',
    payshapName: enabled ? s.payshap_name || '' : '',
    bundles: bundleList(),
    dailyCap: DAILY_CAP,
  };
}
