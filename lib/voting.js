import { q } from './db.js';
import { DEFAULT_SETTINGS } from './seed.js';

export async function getSettings() {
  const rows = await q('select key, value from settings');
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

// Phase is always decided by server time.
export function votingState(s, now = new Date()) {
  const opens = s.opens_at ? new Date(s.opens_at) : null;
  const closes = s.closes_at ? new Date(s.closes_at) : null;
  let phase;
  if (s.lock_mode === 'open') phase = 'open';
  else if (s.lock_mode === 'locked') phase = closes && now >= closes ? 'closed' : 'locked';
  else if (closes && now >= closes) phase = 'closed';
  else if (opens && now >= opens) phase = 'open';
  else phase = 'locked';
  return {
    phase,
    open: phase === 'open',
    mode: s.lock_mode,
    // The opening date only means something when the lock is automatic; a manual lock shows no date.
    opensAt: s.lock_mode === 'auto' && opens && !isNaN(opens) ? opens.toISOString() : null,
    closesAt: closes && !isNaN(closes) ? closes.toISOString() : null,
    now: now.toISOString(),
  };
}
