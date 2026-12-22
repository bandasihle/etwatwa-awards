import { icon } from './icons.js';
export { icon };

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, el = document) => el.querySelector(s);

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : await res.text();
  if (!res.ok) { const e = new Error((data && data.error) || 'Something went wrong'); e.status = res.status; e.data = data; throw e; }
  return data;
}

const TZ = 'Africa/Johannesburg';
export const fmtDate = (iso, opts = {}) => new Intl.DateTimeFormat('en-ZA', { timeZone: TZ, day: 'numeric', month: 'long', ...opts }).format(new Date(iso));
export const fmtDateTime = (iso) => new Intl.DateTimeFormat('en-ZA', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
export const fmtShort = (iso) => new Intl.DateTimeFormat('en-ZA', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
export const fmtNum = (n) => new Intl.NumberFormat('en-ZA').format(n);

// Every finalist has a ballot number in the category; with a photo the number sits in the corner.
export function ballot(n, num, size = '') {
  const sz = size ? ` s${size}` : '';
  if (n.photo_url) return `<span class="ballot${sz} has-photo" aria-label="Number ${num}"><img src="${esc(n.photo_url)}" alt="" loading="lazy" referrerpolicy="no-referrer"><b>${num}</b></span>`;
  return `<span class="ballot${sz}" aria-label="Number ${num}">${num}</span>`;
}

export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

// ---------- app state
export const app = { state: null, me: null, skew: 0 };

export async function boot() {
  const [state, me] = await Promise.all([api('/api/state'), api('/api/me')]);
  app.state = state; app.me = me;
  app.skew = new Date(state.voting.now).getTime() - Date.now();
  renderChrome();
  return app;
}

export const serverNow = () => Date.now() + app.skew;

function renderChrome() {
  const who = $('.who');
  if (who) {
    who.innerHTML = app.me.signedIn
      ? `<span class="hide-sm">Signed in</span><button type="button" data-logout>${icon('logout', 'sm')}Sign out</button>`
      : '';
    who.querySelector('[data-logout]')?.addEventListener('click', async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); location.reload(); });
  }
  if (app.state.demo && !$('.demo-bar')) {
    const bar = document.createElement('div');
    bar.className = 'demo-bar';
    bar.innerHTML = 'Demo site · these finalists are samples, not the real nominees';
    $('.top')?.after(bar);
  }
  const yr = $('[data-event]');
  if (yr) yr.textContent = app.state.event;
}

// ---------- countdown
export function countdown(targetIso, el, onDone) {
  const tick = () => {
    let s = Math.max(0, Math.floor((new Date(targetIso).getTime() - serverNow()) / 1000));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const parts = [[d, d === 1 ? 'day' : 'days', ''], [h, 'hours', ''], [m, 'minutes', ''], [s, 'seconds', 'sec']];
    el.innerHTML = parts.map(([v, l, c]) => `<div class="${c}"><b>${String(v).padStart(2, '0')}</b><span>${l}</span></div>`).join('');
    el.setAttribute('aria-label', `${d} days ${h} hours ${m} minutes`);
    if (new Date(targetIso).getTime() - serverNow() <= 0) { clearInterval(t); onDone?.(); }
  };
  const t = setInterval(tick, 1000); tick();
  return () => clearInterval(t);
}

export function countText(targetIso, el, onDone) {
  const tick = () => {
    const ms = new Date(targetIso).getTime() - serverNow();
    let m = Math.max(0, Math.ceil(ms / 60000));
    const d = Math.floor(m / 1440); m -= d * 1440;
    const h = Math.floor(m / 60); m -= h * 60;
    const p = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`;
    el.textContent = d ? `${p(d, 'day')}, ${p(h, 'hour')}` : h ? `${p(h, 'hour')}, ${p(m, 'minute')}` : p(m, 'minute');
    if (ms <= 0) { clearInterval(t); onDone?.(); }
  };
  const t = setInterval(tick, 15000); tick();
  return () => clearInterval(t);
}

// ---------- sheets
let sheetOnClose = null;
export function openSheet(html, { onClose } = {}) {
  closeSheet();
  sheetOnClose = onClose || null;
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) dismiss(); });
  document.addEventListener('keydown', escClose);
  document.body.append(bg);
  document.body.style.overflow = 'hidden';
  // Focus the first text field, otherwise the dialog itself, so Enter never casts a vote by accident.
  const dlg = bg.firstElementChild; dlg.tabIndex = -1;
  setTimeout(() => (bg.querySelector('input:not([type=hidden])') || dlg).focus(), 50);
  return bg.firstElementChild;
}
function dismiss() { const f = sheetOnClose; closeSheet(); f?.(); }
function escClose(e) { if (e.key === 'Escape') dismiss(); }
export function closeSheet() {
  document.querySelector('.sheet-bg')?.remove();
  document.body.style.overflow = '';
  document.removeEventListener('keydown', escClose);
  sheetOnClose = null;
}

const loaded = {};
function loadScript(src) {
  loaded[src] ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.append(s);
  });
  return loaded[src];
}

// Sign-in sheet. Resolves once the voter has a session.
export function signIn(reason = 'Sign in to vote') {
  return new Promise((resolve) => {
    const { googleClientId, demo } = app.state;
    const sheet = openSheet(`
      <h2>${esc(reason)}</h2>
      <p>Google only confirms it's you. We don't keep your name or email.</p>
      ${googleClientId ? '<div class="gbtn" id="gbtn"></div>' : ''}
      ${demo ? `
        <form id="demo-form" class="demo-form">
          <div class="field"><label for="demo-name">${googleClientId ? 'Or use a demo name' : 'Demo sign-in: type any name'}</label>
          <input class="input" id="demo-name" maxlength="60" autocomplete="off" required placeholder="e.g. Thandi"></div>
          <div class="actions"><button class="btn navy block" type="submit">Continue</button></div>
        </form>` : ''}
      ${!googleClientId && !demo ? `<p class="err">You can't sign in right now.</p>` : ''}
      <p class="err" id="sign-err" hidden></p>
      <p class="fine"><a href="/rules">Rules and privacy</a></p>`, { onClose: () => resolve(false) });
    const err = (m) => { const e = sheet.querySelector('#sign-err'); e.textContent = m; e.hidden = false; };
    const done = async () => { app.me = await api('/api/me'); renderChrome(); closeSheet(); resolve(true); };
    if (googleClientId) {
      loadScript('https://accounts.google.com/gsi/client').then(() => {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async ({ credential }) => {
            try { await api('/api/auth/google', { method: 'POST', body: { credential } }); await done(); } catch (e) { err(e.message); }
          },
        });
        window.google.accounts.id.renderButton(sheet.querySelector('#gbtn'), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', width: 300 });
      }).catch(() => err('Google sign-in could not load. Check your connection'));
    }
    sheet.querySelector('#demo-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api('/api/auth/demo', { method: 'POST', body: { name: sheet.querySelector('#demo-name').value } }); await done(); } catch (x) { err(x.message); }
    });
  });
}

// Full vote flow: sign in if needed → confirm → submit → done.
export async function startVote(category, nominee, onVoted) {
  if (!app.me.signedIn) {
    const ok = await signIn(`Sign in to vote for ${nominee.display_name}`);
    if (!ok) return;
    if (app.me.votes[category.id]) { onVoted?.(); return; }
  }
  const siteKey = app.state.turnstileSiteKey;
  const sheet = openSheet(`
    <h2>Confirm your vote</h2>
    <p>You can't change it once it's in.</p>
    <div class="pick">${ballot(nominee, category.nominees.findIndex((x) => x.id === nominee.id) + 1, 48)}<div><small>${esc(category.name)}</small><b>${esc(nominee.display_name)}</b></div></div>
    ${siteKey ? '<div class="ts" id="ts"></div>' : ''}
    <p class="err" id="vote-err" hidden></p>
    <div class="actions">
      <button class="btn gold block" type="button" id="confirm">${icon('check')}Vote for ${esc(nominee.display_name)}</button>
      <button class="btn ghost block" type="button" data-close>Cancel</button>
    </div>`);
  let tsToken = '';
  if (siteKey) {
    loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => {
      window.turnstile.render(sheet.querySelector('#ts'), { sitekey: siteKey, callback: (t) => { tsToken = t; }, 'expired-callback': () => { tsToken = ''; } });
    });
  }
  const btn = sheet.querySelector('#confirm');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const err = sheet.querySelector('#vote-err'); err.hidden = true;
    try {
      const r = await api('/api/vote', { method: 'POST', body: { categoryId: category.id, nomineeId: nominee.id, turnstileToken: tsToken } });
      app.me.votes[category.id] = nominee.id;
      showDone(r, category, nominee, onVoted);
      onVoted?.();
    } catch (e) {
      if (e.status === 409) { app.me = await api('/api/me'); onVoted?.(); }
      err.textContent = e.message; err.hidden = false; btn.disabled = e.status === 409;
      if (window.turnstile && siteKey) { try { window.turnstile.reset(); } catch { /* ignore */ } tsToken = ''; }
    }
  });
}

function showDone(r, category, nominee, onChange) {
  const url = finalistUrl(category, nominee);
  const msg = `I just voted for ${r.nominee} in ${r.category} at the ${app.state.event}. Vote free here: ${url}`;
  const paid = app.state.paid?.enabled;
  const standing = category.standing?.(nominee.id) || '';
  const sheet = openSheet(`
    <div class="done">${icon('check')}</div>
    <h2>Your vote is in</h2>
    <p>You voted for <b>${esc(r.nominee)}</b>.${standing ? ` ${esc(standing)}` : ''}</p>
    ${paid ? `<div class="boost-ask"><b>Want to push ${esc(r.nominee)} further?</b><span>Add 10 more votes for R35, up to 100 a day.</span>
      <button class="btn gold block" type="button" id="boost-now">${icon('bolt')}Boost ${esc(r.nominee)} · 18+</button></div>` : ''}
    <p class="share-lead">Ask your friends to vote too.</p>
    <div class="share">
      <a class="btn line" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">${icon('chat')}WhatsApp</a>
      <a class="btn line" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}">${icon('share')}Facebook</a>
    </div>
    <div class="actions">
      ${category.next ? `<a class="btn navy block" href="/category?c=${encodeURIComponent(category.next.slug)}">Next: ${esc(category.next.name)}${icon('arrowRight')}</a>` : '<a class="btn navy block" href="/">Back to all categories</a>'}
      <button class="btn ghost block" type="button" data-close>Close</button>
    </div>`);
  sheet.querySelector('#boost-now')?.addEventListener('click', () => buyVotes(category, nominee, onChange));
  return sheet;
}

// A link straight to one finalist: opens their category with them highlighted.
export const finalistUrl = (category, nominee) => `${location.origin}/category?c=${encodeURIComponent(category.slug)}&f=${nominee.id}`;

export function shareText(category, nominee) {
  const paid = app.state.paid?.enabled;
  return `Vote for ${nominee.display_name} in ${category.name} at the ${app.state.event}. One free vote${paid ? ', or boost with 10 votes for R35' : ''}: ${finalistUrl(category, nominee)}`;
}

// ---------- paid votes (EFT)
export const rand = (n) => `R${new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 2 }).format(n)}`;

async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast(text); }
  btn?.blur();
}

// Sign in if needed → choose a bundle and confirm 18+ → order with a reference → payment details.
export async function buyVotes(category, nominee, onChange) {
  const paid = app.state.paid;
  if (!paid?.enabled) return;
  if (!app.me.signedIn) {
    const ok = await signIn(`Sign in to boost ${nominee.display_name}`);
    if (!ok) return;
    onChange?.();
  }
  const sheet = openSheet(`
    <h2>Boost ${esc(nominee.display_name)}</h2>
    <div class="pick">${ballot(nominee, category.nominees.findIndex((x) => x.id === nominee.id) + 1, 48)}<div><small>${esc(category.name)}</small><b>${esc(nominee.display_name)}</b></div></div>
    ${category.standing?.(nominee.id) ? `<p class="standing">${icon('trophy', 'sm')}${esc(category.standing(nominee.id))}</p>` : ''}
    <form id="buy-form">
      <fieldset class="bundles"><legend>Choose your boost</legend>
        ${paid.bundles.map((b, i) => `<label class="bundle"><input type="radio" name="bundle" value="${esc(b.key)}" ${i === 0 ? 'checked' : ''}>${b.onceOff ? '<span class="b-tag">Once-off</span>' : ''}<span class="b-votes">${b.votes} votes</span><span class="b-price">${rand(b.rand)}</span></label>`).join('')}
      </fieldset>
      <label class="check"><input type="checkbox" name="adult" required><span>I'm 18 or older and I accept the <a href="/rules#paid" target="_blank" rel="noopener">boost rules</a></span></label>
      <p class="err" id="buy-err" hidden></p>
      <div class="actions">
        <button class="btn gold block" type="submit">Get payment details</button>
        <button class="btn ghost block" type="button" data-close>Cancel</button>
      </div>
    </form>`);
  sheet.querySelector('#buy-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const btn = f.querySelector('[type=submit]'); const err = sheet.querySelector('#buy-err');
    btn.disabled = true; err.hidden = true;
    try {
      const o = await api('/api/orders', { method: 'POST', body: { categoryId: category.id, nomineeId: nominee.id, bundle: f.bundle.value, adult: f.adult.checked } });
      app.me = await api('/api/me');
      showPayment(o, onChange);
      onChange?.();
    } catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; }
  });
}

export function showPayment(o, onChange) {
  const acc = o.account || app.state.paid?.account;
  if (!acc) { toast("Boosts aren't open right now"); return; }
  const amount = o.amount ?? o.amount_cents / 100;
  const sheet = openSheet(`
    <h2>Pay ${rand(amount)} by EFT</h2>
    <p>Your boost of ${o.votes} votes for <b>${esc(o.nominee)}</b> counts once Etwatwa TV sees your payment. An EFT from another bank can take a day or more to arrive.</p>
    <dl class="paybox">
      <div><dt>Bank</dt><dd><b>${esc(acc.bank)}</b></dd></div>
      <div><dt>Account name</dt><dd><b>${esc(acc.holder)}</b></dd></div>
      <div><dt>Account number</dt><dd><b>${esc(acc.number)}</b><button class="btn line sm" type="button" data-copy="${esc(acc.number)}">${icon('copy', 'sm')}Copy</button></dd></div>
      ${acc.type ? `<div><dt>Account type</dt><dd><b>${esc(acc.type)}</b></dd></div>` : ''}
      <div><dt>Branch code</dt><dd><b>${esc(acc.branch)}</b></dd></div>
      <div><dt>Amount</dt><dd><b>${rand(amount)}</b></dd></div>
      <div class="ref"><dt>Reference</dt><dd><b>${esc(o.ref)}</b><button class="btn line sm" type="button" data-copy="${esc(o.ref)}">${icon('copy', 'sm')}Copy</button></dd></div>
    </dl>
    <ol class="paysteps">
      <li>Open your banking app and add the account above as a new beneficiary.</li>
      <li>Pay <b>${rand(amount)}</b> into that account.</li>
      <li>Use <b>${esc(o.ref)}</b> as the reference, exactly as shown. Without it we can't match your payment.</li>
    </ol>
    <div class="actions">
      <button class="btn navy block" type="button" data-close>I've paid</button>
      <button class="btn ghost block" type="button" id="cancel-order">Cancel this order</button>
    </div>`);
  sheet.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copy(b.dataset.copy, b)));
  sheet.querySelector('#cancel-order').addEventListener('click', async () => {
    try {
      await api(`/api/orders/${encodeURIComponent(o.ref)}/cancel`, { method: 'POST', body: {} });
      app.me = await api('/api/me');
      closeSheet(); toast('Order cancelled'); onChange?.();
    } catch (x) { toast(x.message); }
  });
}
