// Paid votes: bundles, limits and payment references. Prices live only on the server;
// the browser sends a bundle key and never an amount.
import crypto from 'node:crypto';

// R3.50 a vote. The 200 bundle is a once-off per voter per category and sits outside the daily cap.
export const BUNDLES = {
  v10: { cents: 3500, votes: 10 },
  v20: { cents: 7000, votes: 20 },
  v30: { cents: 10500, votes: 30 },
  v50: { cents: 17500, votes: 50 },
  v100: { cents: 35000, votes: 100 },
  v200: { cents: 70000, votes: 200, onceOff: true },
};

export const DAILY_CAP = 100;      // paid votes per voter, per category, per SAST day (pending + approved), not counting the once-off
export const MAX_PENDING = 3;      // unpaid orders a voter can have waiting at once

export const bundleList = () => Object.entries(BUNDLES).map(([key, b]) => ({ key, rand: b.cents / 100, votes: b.votes, onceOff: Boolean(b.onceOff) }));
export const ONCE_OFF_KEYS = Object.keys(BUNDLES).filter((k) => BUNDLES[k].onceOff);

// No 0/O, 1/I/L: the voter types this into a banking app, so it must be hard to mistype.
const ALPHA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function makeRef() {
  const bytes = crypto.randomBytes(6);
  let s = '';
  for (const b of bytes) s += ALPHA[b % ALPHA.length];
  return `ET${s}`;
}

export const normRef = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

// Everything a voter needs for an EFT. The account type is optional.
export const bankReady = (s) => Boolean(s.bank_name && s.bank_holder && s.bank_account && s.bank_branch);

// Paid voting is live only when an admin switched it on, the bank details are complete and voting is open.
export function paidState(s, voting) {
  const enabled = s.paid_mode === 'on' && bankReady(s) && voting.open;
  return {
    enabled,
    account: enabled ? { bank: s.bank_name, holder: s.bank_holder, number: s.bank_account, type: s.bank_type || '', branch: s.bank_branch } : null,
    bundles: bundleList(),
    dailyCap: DAILY_CAP,
  };
}
