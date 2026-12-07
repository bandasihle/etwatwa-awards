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

// Public nominee fields only. phone_enc never leaves the admin API.
const PUBLIC_NOMINEE = 'n.id, n.category_id, n.display_name, n.tagline, n.social_url, n.photo_url';

export async function state() {
  const s = await getSettings();
  return {
    event: s.event_name,
    voting: votingState(s),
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
  return { signedIn: true, via: s.via, votes: Object.fromEntries(rows.map((r) => [r.category_id, r.nominee_id])) };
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
    `select n.id, n.category_id, n.display_name, n.tagline, coalesce(t.n, 0)::int as votes
       from nominees n
       left join (select nominee_id, count(*) as n from votes where status = 'valid' group by nominee_id) t on t.nominee_id = n.id
      order by votes desc, n.sort, n.id`,
  );
  return {
    hidden: false,
    visibility: vis,
    voting: v,
    categories: cats.map((c) => {
      const list = rows.filter((r) => r.category_id === c.id);
      const total = list.reduce((a, r) => a + r.votes, 0);
      const ranked = list.map(({ category_id, ...r }) => ({ ...r, share: total ? Math.round((r.votes / total) * 1000) / 10 : 0 }));
      if (vis === 'top3') return { ...c, total: null, nominees: ranked.slice(0, 3).map(({ votes, share, ...r }) => r) };
      return { ...c, total, nominees: ranked };
    }),
  };
}
