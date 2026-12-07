import { api, app, boot, esc, icon, countText, fmtDateTime, $ } from './common.js';

let stopClock = null;
let cats = [];

const firstOpen = () => cats.find((c) => !app.me.votes[c.id] && c.nominees.length) || cats[0];

function renderLine() {
  const v = app.state.voting;
  const el = $('#countline');
  const actions = $('#hero-actions');
  stopClock?.(); stopClock = null;
  let target = null;

  if (v.phase === 'open') {
    const voted = cats.filter((c) => app.me.votes[c.id]).length;
    const left = app.me.signedIn ? `You've voted in ${voted} of ${cats.length} categories` : `One free vote in each of the ${cats.length} categories`;
    el.innerHTML = v.closesAt
      ? `<span class="lead-in">${icon('unlock')}Voting closes in</span><span class="t" data-t></span><span>${esc(left)}</span>`
      : `<span class="lead-in">${icon('unlock')}Voting is open</span><span>${esc(left)}</span>`;
    target = v.closesAt;
    const first = firstOpen();
    if (first) actions.innerHTML = `<a class="btn gold" href="/category?c=${encodeURIComponent(first.slug)}">${voted ? 'Keep voting' : 'Start voting'}${icon('arrowRight')}</a><a class="btn on-dark" href="#categories">All categories</a>`;
  } else if (v.phase === 'closed') {
    el.innerHTML = `<span class="lead-in">${icon('lock')}Voting has closed</span><span>Etwatwa TV announces the winners at the ceremony</span>`;
    actions.innerHTML = '<a class="btn gold" href="/results">See results</a><a class="btn on-dark" href="#categories">The finalists</a>';
  } else if (v.opensAt && new Date(v.opensAt) > new Date(v.now)) {
    el.innerHTML = `<span class="lead-in">${icon('lock')}Voting opens in</span><span class="t" data-t></span><span>${esc(fmtDateTime(v.opensAt))}, South African time</span>`;
    target = v.opensAt;
  } else {
    el.innerHTML = `<span class="lead-in">${icon('lock')}Voting opens soon</span><span>Etwatwa TV will announce the date on Facebook</span>`;
  }
  const t = el.querySelector('[data-t]');
  if (t && target) stopClock = countText(target, t, refresh);
}

function names(c) {
  const list = c.nominees.map((n) => n.display_name);
  if (!list.length) return '<span class="more">Finalists are announced after nominations close</span>';
  const shown = list.slice(0, 3).map(esc).join(', ');
  return list.length > 3 ? `${shown} <span class="more">and ${list.length - 3} more</span>` : shown;
}

function renderCats() {
  const v = app.state.voting;
  const voted = cats.filter((c) => app.me.votes[c.id]).length;
  $('#cats-note').textContent = v.phase === 'open'
    ? (app.me.signedIn ? `You've voted in ${voted} of ${cats.length} categories` : 'Choose a category, then vote for one finalist')
    : v.phase === 'closed' ? 'Voting has closed. Thank you to everyone who voted'
      : 'Voting unlocks on 17 December. Get to know the finalists first';
  $('#cats').innerHTML = cats.map((c, i) => {
    const mine = app.me.votes[c.id];
    const state = mine ? `<span class="voted">${icon('check')}Voted</span>`
      : v.phase === 'open' ? `<span class="go">Vote${icon('right', 'sm')}</span>`
        : `<span>${c.nominees.length ? `${c.nominees.length} finalists` : ''}</span>`;
    return `<li><a class="row" href="/category?c=${encodeURIComponent(c.slug)}">
      <span class="no">${i + 1}</span>
      <h3>${esc(c.name)}</h3>
      <span class="state">${state}</span>
      <p class="who-list">${names(c)}</p>
    </a></li>`;
  }).join('');
}

async function refresh() {
  await boot();
  renderLine(); renderCats();
}

(async () => {
  try {
    [cats] = await Promise.all([api('/api/categories'), boot()]);
    renderLine(); renderCats();
  } catch (e) {
    $('#cats').innerHTML = `<li class="err">${esc(e.message)}. Refresh to try again.</li>`;
  }
})();
