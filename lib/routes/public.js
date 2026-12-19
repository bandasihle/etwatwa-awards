import { q, one } from '../db.js';
import { config, DEMO } from '../config.js';
import { HttpError, readJson, clientIp, uaFamily, text, int } from '../http.js';
import { voterId, ipHash, hmac } from '../crypto.js';
import { secrets } from '../config.js';
import { verifyGoogle } from '../google.js';
import { verifyTurnstile, turnstileOn } from '../turnstile.js';
import { limit } from '../ratelimit.js';
import { getSettings, votingState } from '../voting.js';
import { voterSession, setVoter, clearVoter } from '../session.js';
import { BUNDLES, DAILY_CAP, MAX_PENDING, ONCE_OFF_KEYS, makeRef, normRef, paidState } from '../paid.js';

// Public nominee fields only. phone_enc never leaves the admin API.
const PUBLIC_NOMINEE = 'n.id, n.category_id, n.display_name, n.tagline, n.social_url, n.photo_url';

export async function state() {
  const s = await getSettings();
  const voting = votingState(s);
  return {
    event: s.event_name,
    voting,
    paid: paidState(s, voting),
    results: s.results_visibility,
    demo: DEMO,
    googleClientId: config.googleClientId,
    turnstileSiteKey: turnstileOn() ? config.turnstileSiteKey : '',
  };
}

export async function categories() {
  const cats = await q('select id, slug, name, blurb, sort from categories where visible order by sort, id');
  const noms = await q(`select ${PUBLIC_NOMINEE} from nominees n join categories c on c.id = n.category_id where c.visible order by n.sort, n.id`);
  return cats.map((c) => ({ ...c, nominees: noms.filter((n) => n.category_id === c.id).map(({ category_id, ...n }) => n) }));
}

export async function category(slug) {
  const c = await one('select id, slug, name, blurb, sort from categories where slug = $1 and visible', [String(slug).slice(0, 100)]);
  if (!c) throw new HttpError(404, 'Category not found');
  const nominees = await q(`select ${PUBLIC_NOMINEE} from nominees n where n.category_id = $1 order by n.sort, n.id`, [c.id]);
  const total = await one('select count(*)::int as n from categories where visible');
  const prev = await one('select slug, name from categories where visible and (sort, id) < ($1, $2) order by sort desc, id desc limit 1', [c.sort, c.id]);
  const next = await one('select slug, name from categories where visible and (sort, id) > ($1, $2) order by sort, id limit 1', [c.sort, c.id]);
  return { ...c, total: total.n, prev, next, nominees: nominees.map(({ category_id, ...n }) => n) };
}

export async function me(req) {
  const s = voterSession(req);
  if (!s) return { signedIn: false, votes: {} };
  const rows = await q('select category_id, nominee_id from votes where voter_id = $1', [s.vid]);
  return { signedIn: true, via: s.via, votes: Object.fromEntries(rows.map((r) => [r.category_id, r.nominee_id])), orders: await myOrders(s.vid) };
}

export async function authGoogle(req, res) {
  limit(`auth:${clientIp(req)}`, 20, 60000);
  const body = await readJson(req);
  const g = await verifyGoogle(body.credential);
  setVoter(req, res, voterId(g.sub), 'google');
  return { ok: true };
}

// Demo sign-in: only when DEMO_MODE=1. Lets people try the flow without a Google client id.
export async function authDemo(req, res) {
  if (!DEMO) throw new HttpError(404, 'Not found');
  limit(`auth:${clientIp(req)}`, 20, 60000);
  const body = await readJson(req);
  const name = text(body.name, 60, { required: true, field: 'Name' }).toLowerCase();
  setVoter(req, res, hmac(secrets().VOTER_SECRET, `demo:${name}`), 'demo');
  return { ok: true };
}

export function logout(req, res) { clearVoter(req, res); return { ok: true }; }

export async function vote(req) {
  const ip = clientIp(req);
  limit(`vote:${ip}`, 30, 60000);
  const s = voterSession(req);
  if (!s) throw new HttpError(401, 'Sign in with Google to vote');
  const body = await readJson(req);
  const nomineeId = int(body.nomineeId);
  const categoryId = int(body.categoryId);
  if (!nomineeId || !categoryId) throw new HttpError(400, 'Choose a finalist');

  const v = votingState(await getSettings());
  if (!v.open) throw new HttpError(423, v.phase === 'closed' ? 'Voting has closed' : 'Voting is not open yet');

  await verifyTurnstile(body.turnstileToken, ip);

  const day = new Date().toISOString().slice(0, 10);
  const ins = await one(
    `insert into votes (voter_id, category_id, nominee_id, ip_hash, ua_family)
     select $1, n.category_id, n.id, $3, $4
       from nominees n join categories c on c.id = n.category_id
      where n.id = $2 and c.id = $5 and c.visible
     on conflict (voter_id, category_id) do nothing
     returning id`,
    [s.vid, nomineeId, ipHash(ip, day), uaFamily(req.headers['user-agent']), categoryId],
  );
  if (ins) {
    const n = await one('select n.display_name, c.name as category, c.slug from nominees n join categories c on c.id = n.category_id where n.id = $1', [nomineeId]);
    return { ok: true, nominee: n.display_name, category: n.category, slug: n.slug };
  }
  const prior = await one(
    'select n.display_name from votes v join nominees n on n.id = v.nominee_id where v.voter_id = $1 and v.category_id = $2',
    [s.vid, categoryId],
  );
  if (prior) throw new HttpError(409, `You already voted for ${prior.display_name} in this category`, { nominee: prior.display_name });
  throw new HttpError(404, 'That finalist is not in this category');
}

export async function results({ admin = false } = {}) {
  const s = await getSettings();
  const v = votingState(s);
  const vis = admin ? 'live' : s.results_visibility;
  if (!admin && (vis === 'hidden' || v.phase === 'locked')) return { hidden: true, visibility: vis, voting: v };
  const cats = await q('select id, slug, name, sort from categories where visible order by sort, id');
  const rows = await q(
    `select n.id, n.category_id, n.display_name, n.tagline,
            coalesce(f.n, 0)::int as free, coalesce(p.n, 0)::int as paid, (coalesce(f.n, 0) + coalesce(p.n, 0))::int as votes
       from nominees n
       left join (select nominee_id, count(*) as n from votes where status = 'valid' group by nominee_id) f on f.nominee_id = n.id
       left join (select nominee_id, sum(votes) as n from vote_orders where status = 'approved' group by nominee_id) p on p.nominee_id = n.id
      order by votes desc, n.sort, n.id`,
  );
  return {
    hidden: false,
    visibility: vis,
    voting: v,
    categories: cats.map((c) => {
      const list = rows.filter((r) => r.category_id === c.id);
      const total = list.reduce((a, r) => a + r.votes, 0);
      const ranked = list.map(({ category_id, free, paid, ...r }) => ({ ...r, ...(admin ? { free, paid } : {}), share: total ? Math.round((r.votes / total) * 1000) / 10 : 0 }));
      if (vis === 'top3') return { ...c, total: null, nominees: ranked.slice(0, 3).map(({ votes, share, ...r }) => r) };
      return { ...c, total, nominees: ranked };
    }),
  };
}

// ---- paid votes (PayShap, approved by hand)
async function myOrders(vid) {
  return q(
    `select o.ref, o.category_id, o.nominee_id, n.display_name as nominee, c.name as category,
            o.votes, o.amount_cents, o.status, o.created_at
       from vote_orders o join nominees n on n.id = o.nominee_id join categories c on c.id = o.category_id
      where o.voter_id = $1 and (o.status <> 'cancelled')
      order by o.id desc limit 30`,
    [vid],
  );
}

// SAST calendar day as [start, end) timestamps, for the daily cap.
function sastDay(now = new Date()) {
  const d = new Date(now.getTime() + 2 * 3600000).toISOString().slice(0, 10);
  const start = new Date(`${d}T00:00:00+02:00`);
  return [start.toISOString(), new Date(start.getTime() + 86400000).toISOString()];
}

export async function createOrder(req) {
  const ip = clientIp(req);
  limit(`order:${ip}`, 10, 60000);
  const s = voterSession(req);
  if (!s) throw new HttpError(401, 'Sign in with Google to buy votes');
  const body = await readJson(req);
  const nomineeId = int(body.nomineeId);
  const categoryId = int(body.categoryId);
  const bundle = Object.hasOwn(BUNDLES, body.bundle) ? BUNDLES[body.bundle] : null;
  if (!nomineeId || !categoryId) throw new HttpError(400, 'Choose a finalist');
  if (!bundle) throw new HttpError(400, 'Choose a bundle');
  if (body.adult !== true) throw new HttpError(400, 'Paid votes are for people aged 18 and older');

  const settings = await getSettings();
  const voting = votingState(settings);
  const paid = paidState(settings, voting);
  if (!voting.open) throw new HttpError(423, voting.phase === 'closed' ? 'Voting has closed' : 'Voting is not open yet');
  if (!paid.enabled) throw new HttpError(423, "Paid votes aren't open right now");

  const nom = await one(
    'select n.id, n.display_name, c.id as category_id, c.name as category from nominees n join categories c on c.id = n.category_id where n.id = $1 and c.id = $2 and c.visible',
    [nomineeId, categoryId],
  );
  if (!nom) throw new HttpError(404, 'That finalist is not in this category');

  const pending = await one("select count(*)::int as n from vote_orders where voter_id = $1 and status = 'pending'", [s.vid]);
  if (pending.n >= MAX_PENDING) throw new HttpError(429, `You have ${pending.n} payments waiting. Pay or cancel one first`);
  if (bundle.onceOff) {
    const used = await one("select 1 from vote_orders where voter_id = $1 and category_id = $2 and bundle = $3 and status in ('pending', 'approved') limit 1", [s.vid, categoryId, body.bundle]);
    if (used) throw new HttpError(429, `You've already used the once-off ${bundle.votes} votes in this category`);
  }
  const [from, to] = sastDay();
  const today = await one(
    "select coalesce(sum(votes), 0)::int as n from vote_orders where voter_id = $1 and category_id = $2 and status in ('pending', 'approved') and created_at >= $3 and created_at < $4 and not (bundle = any($5))",
    [s.vid, categoryId, from, to, ONCE_OFF_KEYS],
  );
  if (!bundle.onceOff && today.n + bundle.votes > DAILY_CAP) {
    const left = Math.max(0, DAILY_CAP - today.n);
    throw new HttpError(429, left ? `You can buy ${left} more votes in this category today` : `You've reached ${DAILY_CAP} paid votes in this category today`);
  }

  const day = new Date().toISOString().slice(0, 10);
  for (let attempt = 0; attempt < 5; attempt++) {
    const ref = makeRef();
    const row = await one(
      `insert into vote_orders (ref, voter_id, category_id, nominee_id, bundle, amount_cents, votes, ip_hash, ua_family)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (ref) do nothing returning ref, created_at`,
      [ref, s.vid, categoryId, nomineeId, body.bundle, bundle.cents, bundle.votes, ipHash(ip, day), uaFamily(req.headers['user-agent'])],
    );
    if (row) {
      return {
        ref: row.ref, amount: bundle.cents / 100, votes: bundle.votes, nominee: nom.display_name, category: nom.category,
        payshapId: paid.payshapId, payshapName: paid.payshapName, status: 'pending', created_at: row.created_at,
      };
    }
  }
  throw new HttpError(503, 'Please try again');
}

export async function cancelOrder(req, refRaw) {
  limit(`order:${clientIp(req)}`, 10, 60000);
  const s = voterSession(req);
  if (!s) throw new HttpError(401, 'Sign in first');
  const ref = normRef(refRaw);
  const row = await one(
    "update vote_orders set status = 'cancelled', decided_at = now(), decided_by = 'voter' where ref = $1 and voter_id = $2 and status = 'pending' returning ref",
    [ref, s.vid],
  );
  if (!row) throw new HttpError(409, "That payment can't be cancelled");
  return { ok: true };
}
