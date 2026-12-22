// End-to-end API tests against an in-memory Postgres (PGlite).
process.env.PGLITE_MEMORY = '1';
process.env.DEMO_MODE = '1';
process.env.DATA_DIR = '.data-test';
process.env.FLAG_THRESHOLD = '3';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const { handle } = await import('../lib/app.js');
const { closeDb, q } = await import('../lib/db.js');
const { resetLimits } = await import('../lib/ratelimit.js');

let server; let base;
before(async () => {
  server = http.createServer(handle);
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(async () => { server.close(); await closeDb(); });

function client() {
  const jar = {};
  let csrf = '';
  return {
    set csrf(v) { csrf = v; },
    async call(method, path, body, headers = {}) {
      const res = await fetch(base + path, {
        method,
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '),
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
      const ct = res.headers.get('content-type') || '';
      return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
    },
  };
}

async function adminClient() {
  const a = client();
  const r = await a.call('POST', '/api/admin/demo-login', {});
  a.csrf = r.body.csrf;
  return a;
}

test('a fresh database starts locked with no opening date, so voting never opens by accident', async () => {
  const c = client();
  const s = await c.call('GET', '/api/state');
  assert.equal(s.body.voting.mode, 'locked');
  assert.equal(s.body.voting.opensAt, null);
  assert.equal(s.body.voting.phase, 'locked');
  assert.equal(s.body.paid.enabled, false);
  const cats = await c.call('GET', '/api/categories');
  assert.equal(cats.body.length, 22);
  assert.ok(cats.body.every((x) => x.nominees.length >= 3));
});

test('a vote is refused while voting is locked', async () => {
  resetLimits();
  const c = client();
  await c.call('POST', '/api/auth/demo', { name: 'Thandi' });
  const cat = (await c.call('GET', '/api/categories/best-dj')).body;
  const r = await c.call('POST', '/api/vote', { categoryId: cat.id, nomineeId: cat.nominees[0].id });
  assert.equal(r.status, 423);
});

test('results stay hidden while locked', async () => {
  const r = await client().call('GET', '/api/results');
  assert.equal(r.body.hidden, true);
});

test('admin endpoints refuse without a session, and writes need the CSRF token', async () => {
  const anon = client();
  assert.equal((await anon.call('GET', '/api/admin/overview')).status, 401);
  const a = await adminClient();
  a.csrf = 'wrong';
  assert.equal((await a.call('PUT', '/api/admin/settings', { lock_mode: 'open' })).status, 403);
});

test('cross-site writes are refused', async () => {
  const r = await client().call('POST', '/api/auth/demo', { name: 'x' }, { origin: 'https://evil.example' });
  assert.equal(r.status, 403);
});

test('admin unlocks voting; one vote per category; second vote refused', async () => {
  resetLimits();
  const a = await adminClient();
  const s = await a.call('PUT', '/api/admin/settings', { lock_mode: 'open' });
  assert.equal(s.body.voting.phase, 'open');

  const v = client();
  assert.equal((await v.call('POST', '/api/vote', { categoryId: 1, nomineeId: 1 })).status, 401);
  await v.call('POST', '/api/auth/demo', { name: 'Sipho' });
  const cat = (await v.call('GET', '/api/categories/best-dj')).body;
  const ok = await v.call('POST', '/api/vote', { categoryId: cat.id, nomineeId: cat.nominees[1].id });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.nominee, cat.nominees[1].display_name);
  const again = await v.call('POST', '/api/vote', { categoryId: cat.id, nomineeId: cat.nominees[0].id });
  assert.equal(again.status, 409);
  assert.match(again.body.error, /already voted/);
  const me = await v.call('GET', '/api/me');
  assert.equal(me.body.votes[cat.id], cat.nominees[1].id);
});

test('a finalist from another category is refused', async () => {
  resetLimits();
  const v = client();
  await v.call('POST', '/api/auth/demo', { name: 'Lindi' });
  const dj = (await v.call('GET', '/api/categories/best-dj')).body;
  const mc = (await v.call('GET', '/api/categories/best-mc')).body;
  const r = await v.call('POST', '/api/vote', { categoryId: dj.id, nomineeId: mc.nominees[0].id });
  assert.equal(r.status, 404);
  assert.equal((await q('select count(*)::int as n from votes where voter_id in (select voter_id from votes) and category_id = $1 and nominee_id = $2', [dj.id, mc.nominees[0].id]))[0].n, 0);
});

test('finalists are locked while voting is open', async () => {
  const a = await adminClient();
  const r = await a.call('POST', '/api/admin/nominees', { category_id: 1, display_name: 'Late Entry' });
  assert.equal(r.status, 423);
});

test('nominee phone numbers never reach public endpoints', async () => {
  const a = await adminClient();
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'locked' });
  const add = await a.call('POST', '/api/admin/nominees', { category_id: 2, display_name: 'Phone Test', phone: '+27 82 555 0199' });
  assert.equal(add.status, 200);
  const raw = (await q('select phone_enc from nominees where id = $1', [add.body.id]))[0].phone_enc;
  assert.ok(raw.startsWith('v1.') && !raw.includes('0199'));
  const list = (await a.call('GET', '/api/admin/categories')).body;
  assert.equal(list.find((c) => c.id === 2).nominees.find((n) => n.id === add.body.id).phone, '+27825550199');
  const c = client();
  for (const p of ['/api/categories', '/api/categories/best-mc', '/api/results', '/api/state']) {
    const body = JSON.stringify((await c.call('GET', p)).body);
    assert.ok(!body.includes('0199') && !body.includes('phone'), `phone leaked on ${p}`);
  }
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'open', results_visibility: 'live' });
});

test('live results count valid votes; voided votes drop out and are logged', async () => {
  resetLimits();
  const a = await adminClient();
  const voters = ['A', 'B', 'C'].map(() => client());
  const cat = (await voters[0].call('GET', '/api/categories/best-mc')).body;
  for (const [i, v] of voters.entries()) {
    await v.call('POST', '/api/auth/demo', { name: `mc-voter-${i}` });
    assert.equal((await v.call('POST', '/api/vote', { categoryId: cat.id, nomineeId: cat.nominees[0].id })).status, 200);
  }
  let res = (await client().call('GET', '/api/results')).body;
  assert.equal(res.categories.find((c) => c.id === cat.id).nominees[0].votes, 3);
  const votes = (await a.call('GET', '/api/admin/votes')).body;
  assert.ok(votes.flags.length >= 1, 'same IP casting 3+ votes in a category is flagged');
  const target = votes.votes.find((v) => v.category === cat.name);
  assert.equal((await a.call('POST', `/api/admin/votes/${target.id}/void`, { reason: 'Test duplicate' })).status, 200);
  res = (await client().call('GET', '/api/results')).body;
  assert.equal(res.categories.find((c) => c.id === cat.id).nominees[0].votes, 2);
  const log = (await a.call('GET', '/api/admin/audit')).body;
  assert.ok(log.some((l) => l.action === 'vote.void'));
  assert.ok(log.some((l) => l.action === 'settings.update'));
});

test('top-3 mode hides counts', async () => {
  const a = await adminClient();
  await a.call('PUT', '/api/admin/settings', { results_visibility: 'top3' });
  const res = (await client().call('GET', '/api/results')).body;
  assert.ok(res.categories.every((c) => c.nominees.length <= 3 && c.nominees.every((n) => n.votes === undefined)));
});

test('CSV import adds finalists and reports skipped rows', async () => {
  const a = await adminClient();
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'locked' });
  const csv = 'category,name,tagline,social,phone\nBest Local Brand,Kasi Sneaker Wash,Sneaker cleaning,https://facebook.com/x,0825550100\nNo Such Category,Someone,,,\n"Best Local Brand","=cmd()",,,';
  const r = await a.call('POST', '/api/admin/import', { csv });
  assert.equal(r.status, 200);
  assert.equal(r.body.added, 2);
  assert.equal(r.body.skipped.length, 1);
  const out = await a.call('GET', '/api/admin/export.csv');
  assert.ok(out.body.includes('"\'=Cmd()"'), 'formula injection is neutralised in exports');
});

test('a saved opening date does nothing while an admin lock is on', async () => {
  const a = await adminClient();
  const r = await a.call('PUT', '/api/admin/settings', { lock_mode: 'locked', opens_at: '2026-01-01T00:00:00+02:00' });
  assert.equal(r.body.voting.phase, 'locked');
  const v = client();
  await v.call('POST', '/api/auth/demo', { name: 'locked-check' });
  const cat = (await v.call('GET', '/api/categories/best-dj')).body;
  assert.equal((await v.call('POST', '/api/vote', { categoryId: cat.id, nomineeId: cat.nominees[0].id })).status, 423);
  assert.equal((await v.call('POST', '/api/orders', { categoryId: cat.id, nomineeId: cat.nominees[0].id, bundle: 'v10', adult: true })).status, 423);
  // A manual lock shows no opening date or countdown; an automatic lock does.
  await a.call('PUT', '/api/admin/settings', { opens_at: '2099-01-01T00:00:00+02:00' });
  assert.equal((await v.call('GET', '/api/state')).body.voting.opensAt, null);
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'auto' });
  assert.ok((await v.call('GET', '/api/state')).body.voting.opensAt);
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'locked' });
});

test('closing time after opening; bad settings refused', async () => {
  const a = await adminClient();
  const r = await a.call('PUT', '/api/admin/settings', { lock_mode: 'auto', opens_at: '2026-12-20T00:00:00+02:00', closes_at: '2026-12-18T00:00:00+02:00' });
  assert.equal(r.status, 400);
  assert.equal((await a.call('PUT', '/api/admin/settings', { lock_mode: 'nope' })).status, 400);
});

test('forged session cookie is ignored', async () => {
  const r = await fetch(base + '/api/me', { headers: { cookie: 'ev_v=eyJ0IjoidiIsInZpZCI6IngiLCJleHAiOjk5OTk5OTk5OTk5OTl9.AAAA' } });
  assert.equal((await r.json()).signedIn, false);
});

// ---------- paid votes (EFT, approved by an admin)
const BANK = { bank_name: 'Testbank', bank_holder: 'Etwatwa TV', bank_account: '1234567890', bank_branch: '123456' };
async function paidSetup() {
  resetLimits();
  const a = await adminClient();
  const r = await a.call('PUT', '/api/admin/settings', { lock_mode: 'open', results_visibility: 'live', paid_mode: 'on', ...BANK });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return a;
}

test('paid votes need full bank details before they can be switched on, and stay off while voting is locked', async () => {
  const a = await adminClient();
  await a.call('PUT', '/api/admin/settings', { paid_mode: 'off', bank_name: '', bank_holder: '', bank_account: '', bank_branch: '' });
  assert.equal((await a.call('PUT', '/api/admin/settings', { paid_mode: 'on' })).status, 400);
  assert.equal((await a.call('PUT', '/api/admin/settings', { ...BANK, bank_branch: '', paid_mode: 'on' })).status, 400, 'a missing branch code blocks it');
  assert.equal((await a.call('PUT', '/api/admin/settings', { bank_account: '12<script>' })).status, 400);
  assert.equal((await a.call('PUT', '/api/admin/settings', { bank_branch: '12' })).status, 400);
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'locked', paid_mode: 'on', ...BANK, bank_account: '123 456 7890' });
  const st = (await client().call('GET', '/api/state')).body;
  assert.equal(st.paid.enabled, false);
  assert.equal(st.paid.account, null, 'bank details are not shown while paid votes are off');
  assert.equal((await a.call('GET', '/api/admin/settings')).body.settings.bank_account, '1234567890', 'spaces are stripped');
});

test('an order gets a reference; votes count only after an admin approves it', async () => {
  const a = await paidSetup();
  const v = client();
  assert.equal((await v.call('POST', '/api/orders', { categoryId: 1, nomineeId: 1, bundle: 'v20', adult: true })).status, 401);
  await v.call('POST', '/api/auth/demo', { name: 'paid-1' });
  const cat = (await v.call('GET', '/api/categories/best-choir-of-the-year')).body;
  const nom = cat.nominees[2];
  assert.equal((await v.call('POST', '/api/orders', { categoryId: cat.id, nomineeId: nom.id, bundle: 'v20' })).status, 400, '18+ tick is required');
  assert.equal((await v.call('POST', '/api/orders', { categoryId: cat.id, nomineeId: nom.id, bundle: 'free', adult: true })).status, 400);
  const o = await v.call('POST', '/api/orders', { categoryId: cat.id, nomineeId: nom.id, bundle: 'v20', adult: true, amount: 1 });
  assert.equal(o.status, 200);
  assert.match(o.body.ref, /^ET[2-9A-HJKMNP-Z]{6}$/);
  assert.equal(o.body.amount, 70, 'price comes from the server, not the browser');
  assert.equal(o.body.votes, 20);
  assert.deepEqual(o.body.account, { bank: 'Testbank', holder: 'Etwatwa TV', number: '1234567890', type: '', branch: '123456' });

  const score = async () => (await client().call('GET', '/api/results')).body.categories.find((c) => c.id === cat.id).nominees.find((n) => n.id === nom.id).votes;
  assert.equal(await score(), 0, 'pending orders do not count');

  const list = (await a.call('GET', '/api/admin/orders')).body;
  const row = list.orders.find((x) => x.ref === o.body.ref);
  assert.equal(row.status, 'pending');
  assert.equal((await a.call('POST', `/api/admin/orders/${row.id}`, { action: 'approve' })).status, 200);
  assert.equal((await a.call('POST', `/api/admin/orders/${row.id}`, { action: 'approve' })).status, 409, 'approving twice is refused');
  assert.equal(await score(), 20);

  const pub = JSON.stringify((await client().call('GET', '/api/results')).body);
  assert.ok(!pub.includes('"paid"') && !pub.includes('"free"'), 'public results show only the total');
  const exp = (await a.call('GET', '/api/admin/export.csv')).body;
  assert.ok(exp.includes('Paid votes'));

  assert.equal((await a.call('POST', `/api/admin/orders/${row.id}`, { action: 'reverse' })).status, 400, 'reversing needs a reason');
  assert.equal((await a.call('POST', `/api/admin/orders/${row.id}`, { action: 'reverse', note: 'Payment not received' })).status, 200);
  assert.equal(await score(), 0);
  const log = (await a.call('GET', '/api/admin/audit')).body;
  assert.ok(log.some((l) => l.action === 'order.approve') && log.some((l) => l.action === 'order.reverse'));

  const me = (await v.call('GET', '/api/me')).body;
  assert.equal(me.orders.find((x) => x.ref === o.body.ref).status, 'rejected');
});

test('a voter can cancel their own pending order, not someone else\'s', async () => {
  await paidSetup();
  const v = client(); const w = client();
  await v.call('POST', '/api/auth/demo', { name: 'paid-2' });
  await w.call('POST', '/api/auth/demo', { name: 'paid-3' });
  const cat = (await v.call('GET', '/api/categories/best-choir-of-the-year')).body;
  const o = (await v.call('POST', '/api/orders', { categoryId: cat.id, nomineeId: cat.nominees[0].id, bundle: 'v10', adult: true })).body;
  assert.equal((await w.call('POST', `/api/orders/${o.ref}/cancel`, {})).status, 409);
  assert.equal((await v.call('POST', `/api/orders/${o.ref}/cancel`, {})).status, 200);
  assert.equal((await v.call('POST', `/api/orders/${o.ref}/cancel`, {})).status, 409);
});

test('at most 3 payments waiting, and 100 paid votes per category per day', async () => {
  await paidSetup();
  const v = client();
  await v.call('POST', '/api/auth/demo', { name: 'paid-4' });
  const cat = (await v.call('GET', '/api/categories/best-choir-of-the-year')).body;
  const buy = (bundle) => v.call('POST', '/api/orders', { categoryId: cat.id, nomineeId: cat.nominees[0].id, bundle, adult: true });
  for (let i = 0; i < 3; i++) assert.equal((await buy('v10')).status, 200);
  assert.equal((await buy('v10')).status, 429);
  await q("update vote_orders set status = 'approved' where status = 'pending' and category_id = $1", [cat.id]);
  // 30 used today; 50 more reaches 80; another 30 (110) is over the daily 100.
  assert.equal((await buy('v50')).status, 200);
  const over = await buy('v30');
  assert.equal(over.status, 429);
  assert.match(over.body.error, /20 more votes/);
  // The once-off 200 sits outside the daily cap, but only once per category.
  assert.equal((await buy('v200')).status, 200);
  await q("update vote_orders set status = 'approved' where status = 'pending' and category_id = $1", [cat.id]);
  const again = await buy('v200');
  assert.equal(again.status, 429);
  assert.match(again.body.error, /once-off/);
});

test('paid orders lock finalist edits for that category', async () => {
  const a = await adminClient();
  await a.call('PUT', '/api/admin/settings', { lock_mode: 'locked' });
  const cat = (await client().call('GET', '/api/categories/best-choir-of-the-year')).body;
  const r = await a.call('POST', '/api/admin/nominees', { category_id: cat.id, display_name: 'Late Choir' });
  assert.equal(r.status, 423);
});
