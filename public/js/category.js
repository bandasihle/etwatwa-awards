import { api, app, boot, esc, icon, ballot, fmtDate, fmtDateTime, fmtShort, startVote, buyVotes, showPayment, rand, $ } from './common.js';

const slug = new URLSearchParams(location.search).get('c') || '';
let cat;

function host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }

function notice() {
  const v = app.state.voting;
  const mine = app.me.votes[cat.id];
  if (mine) {
    const n = cat.nominees.find((x) => x.id === mine);
    return `<div class="notice ok">${icon('check')}<span>You voted for <b>${esc(n ? n.display_name : 'a finalist')}</b> .</span></div>`;
  }
  if (v.phase === 'open') return `<div class="notice">${icon('shield')}<span><b>You have one free vote here</b>${v.closesAt ? `, until ${esc(fmtDateTime(v.closesAt))}` : ''}.</span></div>`;
  if (v.phase === 'closed') return `<div class="notice plain">${icon('lock')}<span><b>Voting has closed.</b></span></div>`;
  const future = v.opensAt && new Date(v.opensAt) > new Date(v.now);
  return `<div class="notice plain">${icon('lock')}<span><b>You can vote${future ? ` from ${esc(fmtDateTime(v.opensAt))}` : ' soon'}.</b></span></div>`;
}

function action(n) {
  const v = app.state.voting;
  const mine = app.me.votes[cat.id];
  const buy = app.state.paid?.enabled ? `<button class="btn line sm" type="button" data-buy="${n.id}" aria-label="Buy votes for ${esc(n.display_name)}">Buy votes</button>` : '';
  if (mine === n.id) return `<div class="acts"><span class="voted">${icon('check')}Your vote</span>${buy}</div>`;
  if (mine) return buy ? `<div class="acts">${buy}</div>` : '';
  if (v.phase === 'open') return `<div class="acts"><button class="btn navy sm" type="button" data-vote="${n.id}" aria-label="Vote for ${esc(n.display_name)}">Vote</button>${buy}</div>`;
  if (v.phase === 'locked') return `<span class="lock-chip">${icon('lock')}${v.opensAt && new Date(v.opensAt) > new Date(v.now) ? esc(fmtDate(v.opensAt, { month: 'short' })) : 'Locked'}</span>`;
  return '';
}

const STATUS = { pending: ['Waiting for payment', ''], approved: ['Counted', 'ok'], rejected: ['Not counted', 'bad'] };

function myPaid() {
  const list = (app.me.orders || []).filter((o) => o.category_id === cat.id);
  if (!list.length) return '';
  return `<section class="mypaid"><h2>Your paid votes</h2><ul>
    ${list.map((o) => `<li><div><b>${o.votes} votes for ${esc(o.nominee)}</b><span>${esc(o.ref)} · ${rand(o.amount_cents / 100)} · ${esc(fmtShort(o.created_at))}</span></div>
      <span class="pill ${STATUS[o.status]?.[1] || ''}">${esc(STATUS[o.status]?.[0] || o.status)}</span>
      ${o.status === 'pending' ? `<button class="btn line sm" type="button" data-pay="${esc(o.ref)}">Payment details</button>` : ''}</li>`).join('')}
  </ul></section>`;
}

function render() {
  document.title = `${cat.name} · Etwatwa TV Entertainment Awards`;
  const mine = app.me.votes[cat.id];
  $('#view').innerHTML = `
    <div class="crumbs"><a href="/">${icon('left', 'sm')}All categories</a></div>
    <div class="cat-head">
      <h1>${esc(cat.name)}</h1>
      ${cat.blurb ? `<p>${esc(cat.blurb)}</p>` : ''}
    </div>
    ${notice()}
    ${myPaid()}
    <ol class="noms">
      ${cat.nominees.length ? cat.nominees.map((n, i) => `
        <li class="nom${mine === n.id ? ' mine' : mine ? ' dim' : ''}">
          ${ballot(n, i + 1)}
          <div class="info">
            <h3>${esc(n.display_name)}</h3>
            ${n.tagline ? `<p>${esc(n.tagline)}</p>` : ''}
            ${n.social_url ? `<a class="social" href="${esc(n.social_url)}" target="_blank" rel="noopener nofollow">${icon('external', 'sm')}${esc(host(n.social_url))}</a>` : ''}
          </div>
          ${action(n)}
        </li>`).join('') : '<li class="muted">No finalists yet</li>'}
    </ol>
    <nav class="pager" aria-label="Other categories">
      ${cat.prev ? `<a href="/category?c=${encodeURIComponent(cat.prev.slug)}"><span>${icon('left', 'sm')}Previous</span>${esc(cat.prev.name)}</a>` : '<span></span>'}
      ${cat.next ? `<a class="next" href="/category?c=${encodeURIComponent(cat.next.slug)}"><span>Next${icon('right', 'sm')}</span>${esc(cat.next.name)}</a>` : '<span></span>'}
    </nav>`;
  $('#view').querySelectorAll('[data-vote]').forEach((b) => b.addEventListener('click', () => {
    const n = cat.nominees.find((x) => x.id === Number(b.dataset.vote));
    startVote(cat, n, render);
  }));
  $('#view').querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
    const n = cat.nominees.find((x) => x.id === Number(b.dataset.buy));
    buyVotes(cat, n, render);
  }));
  $('#view').querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => {
    const o = app.me.orders.find((x) => x.ref === b.dataset.pay);
    if (o) showPayment(o, render);
  }));
}

(async () => {
  try {
    const [c, , all] = await Promise.all([api(`/api/categories/${encodeURIComponent(slug)}`), boot(), api('/api/categories')]);
    cat = c;
    cat.position = all.findIndex((x) => x.id === c.id) + 1;
    render();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty-state"><h2>${e.status === 404 ? 'Category not found' : 'Could not load this page'}</h2><p>${esc(e.message)}</p><p class="cta-row"><a class="btn navy" href="/">All categories</a></p></div>`;
  }
})();
