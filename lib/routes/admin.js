import { q, one } from '../db.js';
import { config, DEMO } from '../config.js';
import { HttpError, readJson, clientIp, text, httpsUrl, int } from '../http.js';
import { encrypt, decrypt } from '../crypto.js';
import { verifyGoogle } from '../google.js';
import { limit } from '../ratelimit.js';
import { getSettings, votingState } from '../voting.js';
import { setAdmin, clearAdmin, isAdminEmail, requireAdmin } from '../session.js';
import { results as publicResults } from './public.js';
import { tidyName } from '../names.js';
import { bankReady, normRef } from '../paid.js';

async function audit(actor, action, target, detail) {
  await q('insert into audit_log(actor, action, target, detail) values ($1, $2, $3, $4)', [actor, action, target ?? null, detail ? JSON.stringify(detail) : null]);
}

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'category';

// Finalists are locked while voting is open, or once a category already has votes.
async function assertEditable(categoryId) {
  const v = votingState(await getSettings());
  if (v.open) throw new HttpError(423, "You can't edit finalists while voting is open");
  if (categoryId) {
    const r = await one('select (select count(*) from votes where category_id = $1) + (select count(*) from vote_orders where category_id = $1) as n', [categoryId]);
    if (Number(r.n) > 0) throw new HttpError(423, "You can't edit finalists once a category has votes");
  }
}

function phoneIn(v) {
  const s = text(v, 30);
  if (!s) return null;
  if (!/^\+?[0-9 ()-]{9,20}$/.test(s)) throw new HttpError(400, 'Phone number looks wrong');
  return encrypt(s.replace(/[^\d+]/g, ''));
}

// ---- auth
export async function login(req, res) {
  limit(`admin-login:${clientIp(req)}`, 10, 60000);
  const body = await readJson(req);
  const g = await verifyGoogle(body.credential);
  if (!isAdminEmail(g.email)) throw new HttpError(403, "You're not on the admin list");
  const csrf = setAdmin(req, res, g.email);
  await audit(g.email, 'admin.login', null, null);
  return { ok: true, email: g.email, csrf };
}

export async function demoLogin(req, res) {
  if (!DEMO) throw new HttpError(404, 'Not found');
  limit(`admin-login:${clientIp(req)}`, 10, 60000);
  const email = 'demo-admin@etwatwa.local';
  const csrf = setAdmin(req, res, email);
  await audit(email, 'admin.login', null, { demo: true });
  return { ok: true, email, csrf };
}

export function logout(req, res) { clearAdmin(req, res); return { ok: true }; }

export function me(req) {
  const a = requireAdmin(req);
  return { email: a.email, csrf: a.csrf, demo: DEMO };
}

// ---- overview
export async function overview(req) {
  requireAdmin(req);
  const s = await getSettings();
  const totals = await one(`select count(*) filter (where status = 'valid')::int as votes,
                                   count(distinct voter_id) filter (where status = 'valid')::int as voters,
                                   count(*) filter (where status = 'voided')::int as voided,
                                   count(*) filter (where status = 'valid' and created_at > now() - interval '1 hour')::int as last_hour
                              from votes`);
  const counts = await one('select (select count(*)::int from categories) as categories, (select count(*)::int from nominees) as nominees');
  const hourly = await q(`select date_trunc('hour', created_at) as hour, count(*)::int as n
                            from votes where status = 'valid' and created_at > now() - interval '24 hours'
                           group by 1 order by 1`);
  const paid = await one(`select coalesce(sum(votes) filter (where status = 'approved'), 0)::int as votes,
                                 coalesce(sum(amount_cents) filter (where status = 'approved'), 0)::int as cents,
                                 count(*) filter (where status = 'pending')::int as pending
                            from vote_orders`);
  const flags = await flagRows();
  const res = await publicResults({ admin: true });
  return { voting: votingState(s), settings: s, totals, paid, counts, hourly, flags: flags.length, results: res.categories };
}

async function flagRows() {
  return q(`select v.ip_hash, c.name as category, count(*)::int as n, max(v.created_at) as last
              from votes v join categories c on c.id = v.category_id
             where v.status = 'valid' and v.created_at > now() - interval '24 hours' and v.ip_hash is not null
             group by v.ip_hash, c.name having count(*) >= $1 order by n desc limit 50`, [config.flagThreshold]);
}

// ---- categories
export async function listCategories(req) {
  requireAdmin(req);
  const cats = await q(`select c.id, c.slug, c.name, c.blurb, c.sort, c.visible,
                               ((select count(*) from votes v where v.category_id = c.id) + (select count(*) from vote_orders o where o.category_id = c.id))::int as votes
                          from categories c order by c.sort, c.id`);
  const noms = await q('select id, category_id, display_name, tagline, social_url, photo_url, phone_enc, sort from nominees order by sort, id');
  return cats.map((c) => ({
    ...c,
    nominees: noms.filter((n) => n.category_id === c.id).map(({ phone_enc, category_id, ...n }) => ({ ...n, phone: decrypt(phone_enc) })),
  }));
}

export async function createCategory(req) {
  const a = requireAdmin(req);
  await assertEditable();
  const b = await readJson(req);
  const name = tidyName(text(b.name, 80, { required: true, field: 'Category name' }));
  const blurb = text(b.blurb, 140);
  let slug = slugify(name);
  if (await one('select 1 from categories where slug = $1', [slug])) slug = `${slug}-${Date.now().toString(36)}`;
  const max = await one('select coalesce(max(sort), 0)::int as m from categories');
  const c = await one('insert into categories(slug, name, blurb, sort) values ($1, $2, $3, $4) returning id, slug, name', [slug, name, blurb, max.m + 1]);
  await audit(a.email, 'category.create', `category:${c.id}`, { name });
  return c;
}

export async function updateCategory(req, id) {
  const a = requireAdmin(req);
  const b = await readJson(req);
  const before = await one('select id, name, blurb, visible, sort from categories where id = $1', [id]);
  if (!before) throw new HttpError(404, 'Category not found');
  const name = b.name !== undefined ? tidyName(text(b.name, 80, { required: true, field: 'Category name' })) : before.name;
  const blurb = b.blurb !== undefined ? text(b.blurb, 140) : before.blurb;
  const visible = b.visible !== undefined ? Boolean(b.visible) : before.visible;
  if (visible !== before.visible) await assertEditable();
  await q('update categories set name = $2, blurb = $3, visible = $4 where id = $1', [id, name, blurb, visible]);
  await audit(a.email, 'category.update', `category:${id}`, { before: { name: before.name, blurb: before.blurb, visible: before.visible }, after: { name, blurb, visible } });
  return { ok: true };
}

export async function moveCategory(req, id) {
  const a = requireAdmin(req);
  const b = await readJson(req);
  const dir = b.dir === 'up' ? 'up' : 'down';
  const all = await q('select id from categories order by sort, id');
  const i = all.findIndex((r) => r.id === id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0) throw new HttpError(404, 'Category not found');
  if (j < 0 || j >= all.length) return { ok: true };
  [all[i], all[j]] = [all[j], all[i]];
  for (let k = 0; k < all.length; k++) await q('update categories set sort = $2 where id = $1', [all[k].id, k + 1]);
  await audit(a.email, 'category.move', `category:${id}`, { dir });
  return { ok: true };
}

export async function deleteCategory(req, id) {
  const a = requireAdmin(req);
  await assertEditable(id);
  const c = await one('delete from categories where id = $1 returning name', [id]);
  if (!c) throw new HttpError(404, 'Category not found');
  await audit(a.email, 'category.delete', `category:${id}`, { name: c.name });
  return { ok: true };
}

// ---- nominees
function nomineeFields(b) {
  return {
    display_name: tidyName(text(b.display_name, 80, { required: true, field: 'Name' })),
    tagline: text(b.tagline, 80),
    social_url: httpsUrl(b.social_url, 'Social link'),
    photo_url: httpsUrl(b.photo_url, 'Photo link'),
  };
}

export async function createNominee(req) {
  const a = requireAdmin(req);
  const b = await readJson(req);
  const categoryId = int(b.category_id);
  if (!categoryId || !(await one('select 1 from categories where id = $1', [categoryId]))) throw new HttpError(400, 'Choose a category');
  await assertEditable(categoryId);
  const f = nomineeFields(b);
  const count = await one('select count(*)::int as n, coalesce(max(sort), 0)::int as m from nominees where category_id = $1', [categoryId]);
  if (count.n >= 100) throw new HttpError(400, 'A category can have at most 100 finalists');
  const n = await one(
    'insert into nominees(category_id, display_name, tagline, social_url, photo_url, phone_enc, sort) values ($1, $2, $3, $4, $5, $6, $7) returning id',
    [categoryId, f.display_name, f.tagline, f.social_url, f.photo_url, phoneIn(b.phone), count.m + 1],
  );
  await audit(a.email, 'nominee.create', `nominee:${n.id}`, { category_id: categoryId, name: f.display_name });
  return n;
}

export async function updateNominee(req, id) {
  const a = requireAdmin(req);
  const before = await one('select id, category_id, display_name, tagline, social_url, photo_url from nominees where id = $1', [id]);
  if (!before) throw new HttpError(404, 'Finalist not found');
  await assertEditable(before.category_id);
  const b = await readJson(req);
  const f = nomineeFields(b);
  await q('update nominees set display_name = $2, tagline = $3, social_url = $4, photo_url = $5, phone_enc = $6 where id = $1',
    [id, f.display_name, f.tagline, f.social_url, f.photo_url, phoneIn(b.phone)]);
  const { id: _i, category_id: _c, ...prev } = before;
  await audit(a.email, 'nominee.update', `nominee:${id}`, { before: prev, after: f, phone_changed: true });
  return { ok: true };
}

export async function deleteNominee(req, id) {
  const a = requireAdmin(req);
  const n = await one('select category_id, display_name from nominees where id = $1', [id]);
  if (!n) throw new HttpError(404, 'Finalist not found');
  await assertEditable(n.category_id);
  await q('delete from nominees where id = $1', [id]);
  await audit(a.email, 'nominee.delete', `nominee:${id}`, { name: n.display_name });
  return { ok: true };
}

// CSV import: category,name,tagline,social_link,phone (header row optional). Max 5 MB, 2000 rows.
export function parseCsv(src) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

export async function importCsv(req) {
  const a = requireAdmin(req);
  await assertEditable();
  const b = await readJson(req);
  const csv = typeof b.csv === 'string' ? b.csv : '';
  if (!csv.trim()) throw new HttpError(400, 'The file is empty');
  if (csv.length > 5 * 1024 * 1024) throw new HttpError(413, 'The file is over 5 MB');
  const rows = parseCsv(csv);
  if (rows.length && /categor/i.test(rows[0][0] || '')) rows.shift();
  if (rows.length > 2000) throw new HttpError(400, 'At most 2000 rows per import');
  const cats = await q('select id, name, slug from categories');
  const find = (v) => { const k = v.trim().toLowerCase(); return cats.find((c) => c.name.toLowerCase() === k || c.slug === k); };
  const added = []; const skipped = [];
  for (const [i, r] of rows.entries()) {
    const cat = find(r[0] || '');
    const name = tidyName(text(r[1], 80));
    if (!cat || !name) { skipped.push({ row: i + 1, reason: !cat ? `Unknown category "${text(r[0], 60)}"` : 'Missing name' }); continue; }
    if (await one('select 1 from votes where category_id = $1 union all select 1 from vote_orders where category_id = $1 limit 1', [cat.id])) { skipped.push({ row: i + 1, reason: `${cat.name} already has votes` }); continue; }
    if (await one('select 1 from nominees where category_id = $1 and lower(display_name) = lower($2)', [cat.id, name])) { skipped.push({ row: i + 1, reason: `${name} is already in ${cat.name}` }); continue; }
    let social = '';
    try { social = httpsUrl(r[3] || ''); } catch { social = ''; }
    let phone = null;
    try { phone = phoneIn(r[4] || ''); } catch { phone = null; }
    const m = await one('select coalesce(max(sort), 0)::int as m from nominees where category_id = $1', [cat.id]);
    await q('insert into nominees(category_id, display_name, tagline, social_url, phone_enc, sort) values ($1, $2, $3, $4, $5, $6)',
      [cat.id, name, text(r[2], 80), social, phone, m.m + 1]);
    added.push({ category: cat.name, name });
  }
  await audit(a.email, 'nominee.import', null, { added: added.length, skipped: skipped.length });
  return { added: added.length, skipped };
}

// ---- settings and voting lock
export async function getSettingsRoute(req) {
  requireAdmin(req);
  const s = await getSettings();
  return { settings: s, voting: votingState(s) };
}

function isoOrEmpty(v, field) {
  const s = text(v, 40);
  if (!s) return '';
  const d = new Date(s);
  if (isNaN(d)) throw new HttpError(400, `${field} is not a valid date`);
  return d.toISOString();
}

export async function putSettings(req) {
  const a = requireAdmin(req);
  const b = await readJson(req);
  const before = await getSettings();
  const next = { ...before };
  if (b.event_name !== undefined) next.event_name = text(b.event_name, 80, { required: true, field: 'Event name' });
  if (b.lock_mode !== undefined) {
    if (!['auto', 'locked', 'open'].includes(b.lock_mode)) throw new HttpError(400, 'Unknown lock mode');
    next.lock_mode = b.lock_mode;
  }
  if (b.opens_at !== undefined) next.opens_at = isoOrEmpty(b.opens_at, 'Opening time');
  if (b.closes_at !== undefined) next.closes_at = isoOrEmpty(b.closes_at, 'Closing time');
  if (b.results_visibility !== undefined) {
    if (!['hidden', 'live', 'top3'].includes(b.results_visibility)) throw new HttpError(400, 'Unknown results setting');
    next.results_visibility = b.results_visibility;
  }
  if (b.paid_mode !== undefined) {
    if (!['off', 'on'].includes(b.paid_mode)) throw new HttpError(400, 'Unknown paid votes setting');
    next.paid_mode = b.paid_mode;
  }
  if (b.bank_name !== undefined) next.bank_name = text(b.bank_name, 40);
  if (b.bank_holder !== undefined) next.bank_holder = text(b.bank_holder, 60);
  if (b.bank_type !== undefined) next.bank_type = text(b.bank_type, 30);
  if (b.bank_account !== undefined) {
    const n = text(b.bank_account, 30).replace(/[\s-]+/g, '');
    if (n && !/^\d{7,16}$/.test(n)) throw new HttpError(400, 'Account number looks wrong. Use only the digits');
    next.bank_account = n;
  }
  if (b.bank_branch !== undefined) {
    const n = text(b.bank_branch, 12).replace(/\s+/g, '');
    if (n && !/^\d{6}$/.test(n)) throw new HttpError(400, 'Branch code must be 6 digits');
    next.bank_branch = n;
  }
  if (next.paid_mode === 'on' && !bankReady(next)) throw new HttpError(400, 'Add the bank, account name, account number and branch code before switching paid votes on');
  if (next.lock_mode === 'auto' && !next.opens_at) throw new HttpError(400, 'Set an opening time first');
  if (next.opens_at && next.closes_at && new Date(next.closes_at) <= new Date(next.opens_at)) throw new HttpError(400, 'Closing time must be after opening time');
  const changed = {};
  for (const k of Object.keys(next)) {
    if (next[k] !== before[k]) {
      changed[k] = { before: before[k], after: next[k] };
      await q('insert into settings(key, value) values ($1, $2) on conflict (key) do update set value = excluded.value', [k, next[k]]);
    }
  }
  if (Object.keys(changed).length) await audit(a.email, 'settings.update', null, changed);
  return { settings: next, voting: votingState(next) };
}

// ---- votes and flags
export async function listVotes(req, url) {
  requireAdmin(req);
  const status = url.searchParams.get('status');
  const ip = text(url.searchParams.get('ip') || '', 40);
  const rows = await q(
    `select v.id, v.created_at, v.status, v.void_reason, v.ip_hash, v.ua_family, substr(v.voter_id, 1, 10) as voter,
            c.name as category, n.display_name as nominee
       from votes v join categories c on c.id = v.category_id join nominees n on n.id = v.nominee_id
      where ($1 = '' or v.status = $1) and ($2 = '' or v.ip_hash = $2)
      order by v.id desc limit 200`,
    [status === 'voided' || status === 'valid' ? status : '', ip],
  );
  return { votes: rows, flags: await flagRows(), threshold: config.flagThreshold };
}

export async function voidVote(req, id, restore = false) {
  const a = requireAdmin(req);
  const b = await readJson(req);
  const reason = text(b.reason, 200, { required: true, field: 'Reason' });
  const v = await one('select status from votes where id = $1', [id]);
  if (!v) throw new HttpError(404, 'Vote not found');
  const s = votingState(await getSettings());
  if (s.phase === 'closed') throw new HttpError(423, "You can't change votes after voting closes");
  await q('update votes set status = $2, void_reason = $3 where id = $1', [id, restore ? 'valid' : 'voided', restore ? null : reason]);
  await audit(a.email, restore ? 'vote.restore' : 'vote.void', `vote:${id}`, { reason });
  return { ok: true };
}

// ---- paid votes: an admin matches each EFT payment in the bank app to its reference, then approves it.
export async function listOrders(req, url) {
  requireAdmin(req);
  const st = url.searchParams.get('status') || 'pending';
  const status = ['pending', 'approved', 'rejected', 'cancelled', 'all'].includes(st) ? st : 'pending';
  const ref = normRef(url.searchParams.get('ref') || '');
  const rows = await q(
    `select o.id, o.ref, o.created_at, o.status, o.votes, o.amount_cents, o.decided_at, o.decided_by, o.note,
            substr(o.voter_id, 1, 10) as voter, o.ip_hash, c.name as category, n.display_name as nominee
       from vote_orders o join categories c on c.id = o.category_id join nominees n on n.id = o.nominee_id
      where ($1 = 'all' or o.status = $1) and ($2 = '' or o.ref like '%' || $2 || '%')
      order by ${status === 'pending' ? 'o.id asc' : 'o.id desc'} limit 300`,
    [ref ? 'all' : status, ref],
  );
  const counts = await q('select status, count(*)::int as n from vote_orders group by status');
  return { orders: rows, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) };
}

// approve: pending -> approved. reject: pending -> rejected. reverse: approved -> rejected (payment bounced or approved by mistake).
// Each change is a single conditional UPDATE, so two admins tapping at once can't count an order twice.
export async function decideOrder(req, id) {
  const a = requireAdmin(req);
  limit(`order-decide:${a.email}`, 120, 60000);
  const b = await readJson(req);
  const action = ['approve', 'reject', 'reverse'].includes(b.action) ? b.action : null;
  if (!action) throw new HttpError(400, 'Unknown action');
  const note = text(b.note, 200, { required: action !== 'approve', field: 'Reason' });
  const [from, to] = action === 'reverse' ? ['approved', 'rejected'] : ['pending', action === 'approve' ? 'approved' : 'rejected'];
  const row = await one(
    `update vote_orders set status = $3, decided_at = now(), decided_by = $4, note = nullif($5, '')
      where id = $1 and status = $2 returning ref, votes, amount_cents, nominee_id`,
    [id, from, to, a.email, note],
  );
  if (!row) {
    const cur = await one('select status from vote_orders where id = $1', [id]);
    if (!cur) throw new HttpError(404, 'Payment not found');
    throw new HttpError(409, `This payment is already ${cur.status}`);
  }
  await audit(a.email, `order.${action}`, `order:${id}`, { ref: row.ref, votes: row.votes, rand: row.amount_cents / 100, ...(note ? { reason: note } : {}) });
  return { ok: true, status: to };
}

export async function auditLog(req) {
  requireAdmin(req);
  return q('select id, actor, action, target, detail, at from audit_log order by id desc limit 300');
}

export async function exportCsv(req) {
  const a = requireAdmin(req);
  const r = await publicResults({ admin: true });
  const esc = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : `"${s.replace(/"/g, '""')}"`; };
  const lines = [['Category', 'Rank', 'Finalist', 'Votes', 'Free votes', 'Paid votes', 'Share %'].map(esc).join(',')];
  for (const c of r.categories) c.nominees.forEach((n, i) => lines.push([c.name, i + 1, n.display_name, n.votes, n.free, n.paid, n.share].map(esc).join(',')));
  await audit(a.email, 'results.export', null, null);
  return '﻿' + lines.join('\r\n');
}
