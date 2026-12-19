import { api, app, boot, esc, icon, ballot, fmtDate, fmtDateTime, fmtShort, fmtNum, startVote, buyVotes, showPayment, shareText, rand, $ } from './common.js';

const params = new URLSearchParams(location.search);
const slug = params.get('c') || '';
const focusId = Number(params.get('f')) || 0;
let cat;
let standings = new Map();
let query = '';

const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const votesWord = (n) => `${fmtNum(n)} vote${n === 1 ? '' : 's'}`;

// Where a finalist stands, following the results setting Etwatwa TV chose: live counts, top 3 only, or nothing.
async function loadStanding() {
  standings = new Map();
  if (app.state.results === 'hidden' || app.state.voting.phase === 'locked') return;
  try {
    const r = await api('/api/results');
    const c = !r.hidden && r.categories.find((x) => x.id === cat.id);
    if (!c) return;
    const list = c.nominees;
    list.forEach((n, i) => {
      let text = '';
      if (r.visibility === 'top3') text = `${n.display_name} is in the top 3 right now.`;
      else if (list.length > 1 && (list[0].votes > 0)) {
        if (i === 0) text = list[1].votes === n.votes ? `${n.display_name} is tied for the lead.` : `${n.display_name} is leading by ${votesWord(n.votes - list[1].votes)}.`;
        else text = list[i - 1].votes === n.votes ? `${n.display_name} is tied for ${ordinal(i)} place.` : `${n.display_name} is ${ordinal(i + 1)}, ${votesWord(list[i - 1].votes - n.votes)} behind ${list[i - 1].display_name}.`;
      }
      if (text) standings.set(n.id, text);
    });
  } catch { /* standings are a bonus; the page works without them */ }
}

const refresh = async () => { await loadStanding(); render(); };

function host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } }

function notice() {
  const v = app.state.voting;
  const mine = app.me.votes[cat.id];
  if (mine) {
    const n = cat.nominees.find((x) => x.id === mine);
    return `<div class="notice ok">${icon('check')}<span>You voted for <b>${esc(n ? n.display_name : 'a finalist')}</b>.</span></div>`;
  }
  if (v.phase === 'open') return `<div class="notice">${icon('shield')}<span><b>You have one free vote here</b>${v.closesAt ? `, until ${esc(fmtDateTime(v.closesAt))}` : ''}.</span></div>`;
  if (v.phase === 'closed') return `<div class="notice plain">${icon('lock')}<span><b>Voting has closed.</b></span></div>`;
  const future = v.opensAt && new Date(v.opensAt) > new Date(v.now);
  return `<div class="notice plain">${icon('lock')}<span><b>You can vote${future ? ` from ${esc(fmtDateTime(v.opensAt))}` : ' soon'}.</b></span></div>`;
}

function action(n) {
  const v = app.state.voting;
  const mine = app.me.votes[cat.id];
  const buy = app.state.paid?.enabled ? `<button class="btn line sm" type="button" data-buy="${n.id}" aria-label="Boost ${esc(n.display_name)}">${icon('bolt', 'sm')}Boost</button>` : '';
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
  const totals = new Map();
  for (const o of list) if (o.status === 'approved') totals.set(o.nominee, (totals.get(o.nominee) || 0) + o.votes);
  return `<section class="mypaid"><h2>Your boosts</h2>
    ${[...totals].map(([name, v]) => `<p class="impact">${icon('bolt', 'sm')}<span>You've boosted <b>${esc(name)}</b> with ${votesWord(v)}.</span></p>`).join('')}
    <ul>
    ${list.map((o) => `<li><div><b>${o.votes} votes for ${esc(o.nominee)}</b><span>${esc(o.ref)} · ${rand(o.amount_cents / 100)} · ${esc(fmtShort(o.created_at))}</span></div>
      <span class="pill ${STATUS[o.status]?.[1] || ''}">${esc(STATUS[o.status]?.[0] || o.status)}</span>
      ${o.status === 'pending' ? `<button class="btn line sm" type="button" data-pay="${esc(o.ref)}">Payment details</button>` : ''}</li>`).join('')}
  </ul></section>`;
}

// Opened from a finalist's own link (?f=id): their card comes first with every way to support them.
function spotlight() {
  const n = cat.nominees.find((x) => x.id === focusId);
  if (!n) return '';
  const i = cat.nominees.indexOf(n);
  const v = app.state.voting;
  const mine = app.me.votes[cat.id];
  const paid = app.state.paid?.enabled;
  const canVote = v.phase === 'open' && !mine;
  const st = standings.get(n.id);
  return `<section class="spot" aria-label="${esc(n.display_name)}">
    <div class="spot-who">${ballot(n, i + 1)}<div><small>Support</small><h2>${esc(n.display_name)}</h2>${n.tagline ? `<p>${esc(n.tagline)}</p>` : ''}</div></div>
    ${st ? `<p class="standing">${icon('trophy', 'sm')}${esc(st)}</p>` : ''}
    <div class="spot-acts">
      ${canVote ? `<button class="btn navy" type="button" data-vote="${n.id}">Vote free</button>` : ''}
      ${paid ? `<button class="btn gold" type="button" data-buy="${n.id}">${icon('bolt', 'sm')}Boost from R10</button>` : ''}
      <a class="btn line" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareText(cat, n))}">${icon('chat', 'sm')}Share on WhatsApp</a>
    </div>
  </section>`;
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
    ${spotlight()}
    ${myPaid()}
    ${cat.nominees.length > 20 ? `<div class="find"><label class="sr" for="find">Find a finalist</label>${icon('search', 'sm')}<input class="input" id="find" type="search" placeholder="Find a finalist in ${cat.nominees.length}" autocomplete="off" value="${esc(query)}"></div><p class="find-none" id="find-none" hidden>No finalist matches that name</p>` : ''}
    <ol class="noms">
      ${cat.nominees.length ? cat.nominees.map((n, i) => `
        <li class="nom${mine === n.id ? ' mine' : mine ? ' dim' : ''}${focusId === n.id ? ' focus' : ''}" data-name="${esc(n.display_name.toLowerCase())}">
          ${ballot(n, i + 1)}
          <div class="info">
            <h3>${esc(n.display_name)}</h3>
            ${n.tagline ? `<p>${esc(n.tagline)}</p>` : ''}
            <div class="links">
              ${n.social_url ? `<a class="social" href="${esc(n.social_url)}" target="_blank" rel="noopener nofollow">${icon('external', 'sm')}${esc(host(n.social_url))}</a>` : ''}
              <a class="social" href="https://wa.me/?text=${encodeURIComponent(shareText(cat, n))}" target="_blank" rel="noopener" aria-label="Share ${esc(n.display_name)} on WhatsApp">${icon('chat', 'sm')}Share</a>
            </div>
          </div>
          ${action(n)}
        </li>`).join('') : '<li class="muted">No finalists yet</li>'}
    </ol>
    <nav class="pager" aria-label="Other categories">
      ${cat.prev ? `<a href="/category?c=${encodeURIComponent(cat.prev.slug)}"><span>${icon('left', 'sm')}Previous</span>${esc(cat.prev.name)}</a>` : '<span></span>'}
      ${cat.next ? `<a class="next" href="/category?c=${encodeURIComponent(cat.next.slug)}"><span>Next${icon('right', 'sm')}</span>${esc(cat.next.name)}</a>` : '<span></span>'}
    </nav>`;
  const find = $('#find');
  if (find) {
    const apply = () => {
      query = find.value;
      const k = query.trim().toLowerCase();
      let shown = 0;
      $('#view').querySelectorAll('.noms .nom').forEach((li) => { const hit = !k || li.dataset.name.includes(k); li.hidden = !hit; shown += hit; });
      $('#find-none').hidden = shown > 0;
    };
    find.addEventListener('input', apply);
    if (query) apply();
  }
  $('#view').querySelectorAll('[data-vote]').forEach((b) => b.addEventListener('click', () => {
    const n = cat.nominees.find((x) => x.id === Number(b.dataset.vote));
    startVote(cat, n, refresh);
  }));
  $('#view').querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
    const n = cat.nominees.find((x) => x.id === Number(b.dataset.buy));
    buyVotes(cat, n, refresh);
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
    cat.standing = (id) => standings.get(id) || '';
    await loadStanding();
    render();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty-state"><h2>${e.status === 404 ? 'Category not found' : 'Could not load this page'}</h2><p>${esc(e.message)}</p><p class="cta-row"><a class="btn navy" href="/">All categories</a></p></div>`;
  }
})();
