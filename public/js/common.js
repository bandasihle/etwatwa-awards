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

// Finalists show their photo when Etwatwa TV adds one; otherwise their ballot number in the category.
export function ballot(n, num, size = '') {
  const sz = size ? ` s${size}` : '';
  if (n.photo_url) return `<span class="ballot${sz}"><img src="${esc(n.photo_url)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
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
      <p>We use your Google account only to make sure each person votes once per category. We never see your password and we don't keep your name or email.</p>
      ${googleClientId ? '<div class="gbtn" id="gbtn"></div>' : ''}
      ${demo ? `
        <form id="demo-form" class="demo-form">
          <div class="field"><label for="demo-name">${googleClientId ? 'Or use a demo name' : 'Demo sign-in: type any name'}</label>
          <input class="input" id="demo-name" maxlength="60" autocomplete="off" required placeholder="e.g. Thandi"></div>
          <div class="actions"><button class="btn navy block" type="submit">Continue</button></div>
        </form>` : ''}
      ${!googleClientId && !demo ? '<p class="err">Sign-in is not set up yet.</p>' : ''}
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
    <p>You get one free vote in each category. Once it's in, it can't be changed.</p>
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
      showDone(r, category);
      onVoted?.();
    } catch (e) {
      if (e.status === 409) { app.me = await api('/api/me'); onVoted?.(); }
      err.textContent = e.message; err.hidden = false; btn.disabled = e.status === 409;
      if (window.turnstile && siteKey) { try { window.turnstile.reset(); } catch { /* ignore */ } tsToken = ''; }
    }
  });
}

function showDone(r, category) {
  const url = `${location.origin}/category?c=${encodeURIComponent(category.slug)}`;
  const msg = `I just voted in ${r.category} at the ${app.state.event}. Cast your free vote here: ${url}`;
  const sheet = openSheet(`
    <div class="done">${icon('check')}</div>
    <h2>Your vote is in</h2>
    <p>Your vote for <b>${esc(r.nominee)}</b> in ${esc(r.category)} is in. Get your friends to vote too.</p>
    <div class="share">
      <a class="btn line" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">${icon('chat')}WhatsApp</a>
      <a class="btn line" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}">${icon('share')}Facebook</a>
    </div>
    <div class="actions">
      ${category.next ? `<a class="btn navy block" href="/category?c=${encodeURIComponent(category.next.slug)}">Next: ${esc(category.next.name)}${icon('arrowRight')}</a>` : '<a class="btn navy block" href="/">Back to all categories</a>'}
      <button class="btn ghost block" type="button" data-close>Close</button>
    </div>`);
  return sheet;
}
