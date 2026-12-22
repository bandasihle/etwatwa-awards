import { esc, icon, ballot, fmtNum, fmtDateTime, fmtShort, openSheet, closeSheet, toast, rand, $ } from './common.js';

const root = $('#root');
const S = { me: null, csrf: '', config: null, view: 'overview', flags: 0 };

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-CSRF-Token': S.csrf } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : await res.text();
  if (res.status === 401 && !path.endsWith('/me')) { S.me = null; renderLogin(); }
  if (!res.ok) { const e = new Error((data && data.error) || 'Something went wrong'); e.status = res.status; throw e; }
  return data;
}

// SAST <-> <input type="datetime-local">
const toInput = (iso) => {
  if (!iso) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const fromInput = (v) => (v ? `${v}:00+02:00` : '');

function phaseText(v) {
  if (v.phase === 'open') return { icon: 'unlock', title: 'Voting is open', sub: v.closesAt ? `Closes ${fmtDateTime(v.closesAt)}` : "You haven't set a closing time" };
  if (v.phase === 'closed') return { icon: 'lock', title: 'Voting has closed', sub: 'Results are frozen' };
  const future = v.opensAt && new Date(v.opensAt) > new Date(v.now);
  return { icon: 'lock', title: 'Voting is locked', sub: v.mode === 'auto' && future ? `Unlocks automatically ${fmtDateTime(v.opensAt)}` : 'Locked by an admin' };
}

// ---------------- login
async function renderLogin() {
  if (!S.config) S.config = await fetch('/api/state').then((r) => r.json());
  root.innerHTML = `<div class="login"><div class="login-card">
    <img src="/img/logo-banner.webp" alt="Etwatwa TV">
    <h1>Admin sign-in</h1>
    ${S.config.googleClientId ? '<div class="gbtn" id="gbtn"></div>' : ''}
    ${S.config.demo ? '<div class="actions"><button class="btn navy block" id="demo">Open the demo admin</button></div>' : ''}
    <p class="err" id="lerr" hidden></p>
  </div></div>`;
  const err = (m) => { const e = $('#lerr'); e.textContent = m; e.hidden = false; };
  $('#demo')?.addEventListener('click', async () => {
    try { const r = await api('/api/admin/demo-login', { method: 'POST', body: {} }); S.csrf = r.csrf; await start(); } catch (e) { err(e.message); }
  });
  if (S.config.googleClientId) {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => {
      window.google.accounts.id.initialize({
        client_id: S.config.googleClientId,
        callback: async ({ credential }) => {
          try { const r = await api('/api/admin/login', { method: 'POST', body: { credential } }); S.csrf = r.csrf; await start(); } catch (e) { err(e.message); }
        },
      });
      window.google.accounts.id.renderButton($('#gbtn'), { theme: 'outline', size: 'large', width: 320 });
    };
    document.head.append(s);
  }
}

// ---------------- shell
const NAV = [
  ['overview', 'Overview', 'dashboard'],
  ['finalists', 'Categories and finalists', 'users'],
  ['lock', 'Voting lock', 'lock'],
  ['payments', 'Payments', 'wallet'],
  ['votes', 'Votes and flags', 'flag'],
  ['graphics', 'Facebook graphics', 'image'],
  ['audit', 'Audit log', 'history'],
];

function shell() {
  root.innerHTML = `<div class="shell">
    <header class="mbar"><a class="brand" href="#overview"><img src="/img/logo-banner.webp" alt="Etwatwa TV"></a>
      <button class="menu-btn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="side"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path class="l1" d="M4 7h16"/><path class="l2" d="M4 12h16"/><path class="l3" d="M4 17h16"/></svg></button></header>
    <div class="scrim"></div>
    <aside class="side" id="side">
      <a class="brand" href="/" target="_blank" rel="noopener"><img src="/img/logo-banner.webp" alt="Etwatwa TV"></a>
      <div class="sec-label">Awards admin</div>
      ${NAV.map(([k, l, i]) => `<a class="item" href="#${k}" data-view="${k}" title="${esc(l)}">${icon(i)}<span class="lbl">${esc(l)}</span>${k === 'votes' ? '<span class="count" id="flagcount" hidden></span>' : ''}${k === 'payments' ? '<span class="count" id="paycount" hidden></span>' : ''}</a>`).join('')}
      <div class="me"><span class="email">${esc(S.me.email)}</span><a class="site-link" href="/" target="_blank" rel="noopener">Open public site</a><button type="button" id="logout">${icon('logout', 'sm')}Sign out</button></div>
    </aside>
    <main class="main" id="main"></main>
  </div>`;
  const shellEl = root.querySelector('.shell'); const mbtn = root.querySelector('.mbar .menu-btn');
  const setNav = (open) => { shellEl.classList.toggle('nav-open', open); document.body.classList.toggle('lock', open); mbtn.setAttribute('aria-expanded', String(open)); mbtn.setAttribute('aria-label', open ? 'Close menu' : 'Menu'); };
  S.closeNav = () => setNav(false);
  mbtn.addEventListener('click', () => setNav(!shellEl.classList.contains('nav-open')));
  root.querySelector('.scrim').addEventListener('click', () => setNav(false));
  root.querySelectorAll('.side a.item').forEach((a) => a.addEventListener('click', () => setNav(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shellEl.classList.contains('nav-open')) { setNav(false); mbtn.focus(); } });
  matchMedia('(min-width: 900px)').addEventListener('change', (m) => { if (m.matches) setNav(false); });
  $('#logout').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST', body: {} }); location.hash = ''; S.me = null; renderLogin(); });
}

function setActive() {
  root.querySelectorAll('[data-view]').forEach((a) => a.toggleAttribute('aria-current', a.dataset.view === S.view));
  root.querySelectorAll('[data-view][aria-current]').forEach((a) => a.setAttribute('aria-current', 'page'));
  const fc = $('#flagcount');
  if (fc) { fc.hidden = !S.flags; fc.textContent = S.flags; }
  const pc = $('#paycount');
  if (pc) { pc.hidden = !S.pending; pc.textContent = S.pending; }
}

async function route() {
  S.view = (location.hash.slice(1) || 'overview');
  if (!VIEWS[S.view]) S.view = 'overview';
  setActive();
  const main = $('#main');
  main.innerHTML = '<div class="sk h240"></div>';
  try { await VIEWS[S.view](main); } catch (e) { main.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; }
  setActive();
}

const head = (no, title, tools = '') => `<div class="page-head"><div><h1>${esc(title)}</h1></div>${tools ? `<div class="tools">${tools}</div>` : ''}</div>`;

// ---------------- overview
function hourlyChart(rows) {
  const now = new Date(); now.setMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => new Date(now.getTime() - (23 - i) * 3600000));
  const map = new Map(rows.map((r) => [new Date(r.hour).getTime(), r.n]));
  const vals = hours.map((h) => map.get(h.getTime()) || 0);
  const max = Math.max(4, ...vals);
  const W = 720; const H = 200; const pl = 32; const pb = 22; const bw = (W - pl) / 24;
  const y = (v) => H - pb - (v / max) * (H - pb - 10);
  const grid = [0, .5, 1].map((f) => { const v = Math.round(max * f); return `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(11,21,48,.08)"/><text x="${pl - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`; }).join('');
  const bars = vals.map((v, i) => `<rect x="${pl + i * bw + 3}" y="${y(v)}" width="${bw - 6}" height="${Math.max(0, H - pb - y(v))}" rx="3" fill="${i === 23 ? '#f2b705' : '#b9c3dc'}"><title>${v} votes</title></rect>`).join('');
  const labels = hours.map((h, i) => (i % 4 === 3 ? `<text x="${pl + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${String(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', hour: '2-digit', hourCycle: 'h23' }).format(h))}:00</text>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Votes per hour, last 24 hours">${grid}${bars}${labels}</svg>`;
}

function leaderboard(cats) {
  return `<div class="lb">${cats.map((c) => {
    const max = Math.max(1, ...c.nominees.map((n) => n.votes));
    return `<div class="c"><h3>${esc(c.name)}<span>${fmtNum(c.total)}</span></h3>
      ${c.nominees.slice(0, 3).map((n, i) => `<div class="bar-row${i === 0 && n.votes ? ' lead' : ''}"><span class="rk">${i + 1}</span><span class="nm">${esc(n.display_name)}</span><span class="ct">${fmtNum(n.votes)}</span><span class="track"><span class="fill" data-w="${Math.round((n.votes / max) * 100)}"></span></span></div>`).join('')}
    </div>`;
  }).join('')}</div>`;
}

const widths = (el) => el.querySelectorAll('.fill[data-w]').forEach((f) => { f.style.width = `${f.dataset.w}%`; });

async function vOverview(main) {
  const o = await api('/api/admin/overview');
  S.flags = o.flags; S.pending = o.paid.pending;
  const p = phaseText(o.voting);
  main.innerHTML = `${head('01', 'Overview', `<a class="btn line sm" href="/api/admin/export.csv">${icon('download', 'sm')}Export results</a>`)}
    <div class="lockcard"><div><div class="st">${icon(p.icon)}${esc(p.title)}</div><p>${esc(p.sub)}</p></div><a class="btn gold sm" href="#lock">Change voting lock</a></div>
    <div class="stats panel">
      <div class="stat"><div class="k">Votes</div><div class="v">${fmtNum(o.totals.votes)}</div><div class="s">${fmtNum(o.totals.voided)} removed</div></div>
      <div class="stat"><div class="k">Voters</div><div class="v">${fmtNum(o.totals.voters)}</div><div class="s">Unique Google accounts</div></div>
      <div class="stat"><div class="k">Last hour</div><div class="v">${fmtNum(o.totals.last_hour)}</div><div class="s">Votes since ${esc(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Johannesburg', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() - 3600000)))}</div></div>
      <div class="stat"><div class="k">Flags</div><div class="v">${fmtNum(o.flags)}</div><div class="s">${o.flags ? '<a href="#votes">Review now</a>' : 'Nothing unusual'}</div></div>
    </div>
    <div class="stats panel paid">
      <div class="stat"><div class="k">Paid votes</div><div class="v">${fmtNum(o.paid.votes)}</div><div class="s">Approved</div></div>
      <div class="stat"><div class="k">Money in</div><div class="v">${rand(o.paid.cents / 100)}</div><div class="s">Approved payments</div></div>
      <div class="stat"><div class="k">Waiting</div><div class="v">${fmtNum(o.paid.pending)}</div><div class="s">${o.paid.pending ? '<a href="#payments">Check payments</a>' : 'Nothing to check'}</div></div>
    </div>
    <div class="ov-grid">
      <div class="panel"><div class="panel-head"><div><h2>Votes per hour, last 24 hours</h2></div></div>${hourlyChart(o.hourly)}</div>
      <div class="panel"><div class="panel-head"><div><h2>Leaders</h2></div></div>${leaderboard(o.results)}</div>
    </div>`;
  widths(main);
}

// ---------------- finalists
let openCats = new Set();

async function vFinalists(main) {
  const [cats, st] = await Promise.all([api('/api/admin/categories'), api('/api/admin/settings')]);
  const lockedAll = st.voting.open;
  S.settings = st.settings;
  main.innerHTML = `${head('02', 'Categories and finalists',
    `<button class="btn line sm" id="imp" ${lockedAll ? 'disabled' : ''}>${icon('upload', 'sm')}Import CSV</button><button class="btn navy sm" id="addcat" ${lockedAll ? 'disabled' : ''}>${icon('plus', 'sm')}Add category</button>`)}
    ${lockedAll ? `<div class="banner">${icon('lock')}<span>You can't edit finalists while voting is open.</span></div>` : ''}
    <input type="file" id="csvfile" accept=".csv,text/csv" hidden>
    <div id="catlist">${cats.map((c, i) => catBlock(c, i, cats.length, lockedAll)).join('')}</div>`;

  main.querySelectorAll('details.cat-ed').forEach((d) => d.addEventListener('toggle', () => { if (d.open) openCats.add(d.dataset.id); else openCats.delete(d.dataset.id); }));
  const reload = () => vFinalists(main);
  $('#addcat').addEventListener('click', () => categorySheet(null, reload));
  $('#imp').addEventListener('click', () => importSheet(reload));
  main.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const { act, id } = b.dataset;
    const cat = cats.find((c) => String(c.id) === (b.dataset.cat || id));
    try {
      if (act === 'up' || act === 'down') { await api(`/api/admin/categories/${id}/move`, { method: 'POST', body: { dir: act } }); reload(); }
      if (act === 'edit-cat') categorySheet(cat, reload);
      if (act === 'vis') { await api(`/api/admin/categories/${id}`, { method: 'PATCH', body: { visible: !cat.visible } }); toast(cat.visible ? 'Hidden from voters' : 'Visible to voters'); reload(); }
      if (act === 'del-cat') confirmSheet(`Delete ${cat.name}?`, "You'll remove its finalists too.", 'Delete category', async () => { await api(`/api/admin/categories/${id}`, { method: 'DELETE' }); openCats.delete(id); reload(); });
      if (act === 'add-nom') nomineeSheet(cat, null, reload);
      if (act === 'copy-link') { const nm = cat.nominees.find((x) => String(x.id) === id); try { await navigator.clipboard.writeText(finalistMessage(cat, nm)); toast(`Copied ${nm.display_name}'s link and message`); } catch { toast(finalistLink(cat, nm)); } }
      if (act === 'edit-nom') nomineeSheet(cat, cat.nominees.find((n) => String(n.id) === id), reload);
      if (act === 'del-nom') { const n = cat.nominees.find((x) => String(x.id) === id); confirmSheet(`Remove ${n.display_name}?`, `You'll remove them from ${cat.name}.`, 'Remove finalist', async () => { await api(`/api/admin/nominees/${id}`, { method: 'DELETE' }); reload(); }); }
    } catch (x) { toast(x.message); }
  }));
}

// Each finalist gets their own link to campaign with. If we have their number, WhatsApp opens straight to them.
const finalistLink = (c, nm) => `${location.origin}/category?c=${encodeURIComponent(c.slug)}&f=${nm.id}`;
const waNumber = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('0') ? `27${d.slice(1)}` : d; };
function finalistMessage(c, nm) {
  const paid = S.settings?.paid_mode === 'on';
  return `Hi ${nm.display_name}, congratulations on being a finalist for ${c.name} at the Etwatwa TV Entertainment Awards! Here is your own voting link. Share it with your fans: they get one free vote${paid ? ', and can boost you with 10 votes for R35' : ''}. ${finalistLink(c, nm)}`;
}

function catBlock(c, i, n, lockedAll) {
  const locked = lockedAll || c.votes > 0;
  return `<details class="cat-ed" data-id="${c.id}" ${openCats.has(String(c.id)) ? 'open' : ''}>
    <summary>
      <span class="no">${String(i + 1).padStart(2, '0')}</span>
      <span class="nm">${esc(c.name)}</span>
      ${c.visible ? '' : '<span class="pill">Hidden</span>'}
      ${locked ? `<span class="pill gold">${icon('lock', 'sm')}</span>` : ''}
      <span class="meta">${c.nominees.length} finalists${c.votes ? ` · ${fmtNum(c.votes)} votes` : ''}</span>
      ${icon('right', 'chev')}
    </summary>
    <div class="body">
      <div class="row-tools">
        <button class="icon-btn" title="Move up" data-act="up" data-id="${c.id}" ${i === 0 ? 'disabled' : ''}>${icon('up', 'sm')}</button>
        <button class="icon-btn" title="Move down" data-act="down" data-id="${c.id}" ${i === n - 1 ? 'disabled' : ''}>${icon('down', 'sm')}</button>
        <button class="btn line sm" data-act="edit-cat" data-id="${c.id}">${icon('pencil', 'sm')}Rename</button>
        <button class="btn line sm" data-act="vis" data-id="${c.id}" ${lockedAll ? 'disabled' : ''}>${icon(c.visible ? 'eyeOff' : 'eye', 'sm')}${c.visible ? 'Hide' : 'Show'}</button>
        <button class="btn line sm" data-act="del-cat" data-id="${c.id}" ${locked ? 'disabled' : ''}>${icon('trash', 'sm')}Delete</button>
      </div>
      <div>
        ${c.nominees.map((nm, ni) => `<div class="nom-row">${ballot(nm, ni + 1, 40)}<div class="info"><b>${esc(nm.display_name)}</b><span>${esc(nm.tagline || 'No description')}${nm.phone ? ` · ${esc(nm.phone.replace(/\d(?=\d{3})/g, '•'))}` : ''}</span></div>
          ${nm.phone ? `<a class="icon-btn" title="Send ${esc(nm.display_name)} their link on WhatsApp" aria-label="Send ${esc(nm.display_name)} their link on WhatsApp" target="_blank" rel="noopener" href="https://wa.me/${waNumber(nm.phone)}?text=${encodeURIComponent(finalistMessage(c, nm))}">${icon('chat', 'sm')}</a>` : ''}
          <button class="icon-btn" title="Copy ${esc(nm.display_name)}'s link" aria-label="Copy ${esc(nm.display_name)}'s link" data-act="copy-link" data-cat="${c.id}" data-id="${nm.id}">${icon('link', 'sm')}</button>
          <button class="icon-btn" title="Edit" data-act="edit-nom" data-cat="${c.id}" data-id="${nm.id}" ${locked ? 'disabled' : ''}>${icon('pencil', 'sm')}</button>
          <button class="icon-btn danger" title="Remove" data-act="del-nom" data-cat="${c.id}" data-id="${nm.id}" ${locked ? 'disabled' : ''}>${icon('trash', 'sm')}</button></div>`).join('') || '<p class="hint">No finalists yet</p>'}
      </div>
      <div><button class="btn navy sm" data-act="add-nom" data-cat="${c.id}" data-id="${c.id}" ${locked ? 'disabled' : ''}>${icon('plus', 'sm')}Add finalist</button></div>
    </div>
  </details>`;
}

function formSheet(title, fields, submitLabel, onSubmit) {
  const sheet = openSheet(`<h2>${esc(title)}</h2><form id="f" class="form-grid">${fields}<p class="err" id="ferr" hidden></p>
    <div class="actions"><button class="btn navy block" type="submit">${esc(submitLabel)}</button><button class="btn ghost block" type="button" data-close>Cancel</button></div></form>`);
  sheet.querySelector('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    const data = Object.fromEntries(new FormData(e.target).entries());
    try { await onSubmit(data); closeSheet(); } catch (x) { const el = sheet.querySelector('#ferr'); el.textContent = x.message; el.hidden = false; btn.disabled = false; }
  });
  return sheet;
}

const fld = (name, label, value = '', { max = 80, type = 'text', required = false, placeholder = '' } = {}) => `<div class="field"><label for="f-${name}">${esc(label)}</label><input class="input" id="f-${name}" name="${name}" type="${type}" maxlength="${max}" value="${esc(value)}" ${required ? 'required' : ''} placeholder="${esc(placeholder)}" autocomplete="off"></div>`;

function categorySheet(cat, done) {
  formSheet(cat ? 'Rename category' : 'Add category',
    fld('name', 'Category name', cat?.name, { required: true }) + fld('blurb', 'Short description', cat?.blurb, { max: 140 }),
    cat ? 'Save' : 'Add category',
    async (d) => { if (cat) await api(`/api/admin/categories/${cat.id}`, { method: 'PATCH', body: d }); else { const c = await api('/api/admin/categories', { method: 'POST', body: d }); openCats.add(String(c.id)); } toast('Saved'); done(); });
}

function nomineeSheet(cat, n, done) {
  formSheet(n ? 'Edit finalist' : `Add finalist to ${cat.name}`,
    fld('display_name', 'Name or stage name', n?.display_name, { required: true })
    + fld('tagline', 'Area, genre or business type', n?.tagline)
    + fld('social_url', 'Social media link', n?.social_url, { max: 300, type: 'url', placeholder: 'https://' })
    + fld('photo_url', 'Photo link (optional)', n?.photo_url, { max: 300, type: 'url', placeholder: 'https://' })
    + fld('phone', 'Phone or WhatsApp', n?.phone, { max: 30, type: 'tel' }),
    n ? 'Save' : 'Add finalist',
    async (d) => { if (n) await api(`/api/admin/nominees/${n.id}`, { method: 'PUT', body: d }); else await api('/api/admin/nominees', { method: 'POST', body: { ...d, category_id: cat.id } }); openCats.add(String(cat.id)); toast('Saved'); done(); });
}

function confirmSheet(title, text, label, fn) {
  const sheet = openSheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><p class="err" id="cerr" hidden></p><div class="actions"><button class="btn navy block" id="ok">${esc(label)}</button><button class="btn ghost block" data-close>Cancel</button></div>`);
  sheet.querySelector('#ok').addEventListener('click', async () => {
    try { await fn(); closeSheet(); } catch (x) { const e = sheet.querySelector('#cerr'); e.textContent = x.message; e.hidden = false; }
  });
}

function importSheet(done) {
  const sheet = openSheet(`<h2>Import finalists from CSV</h2>
    <p>Use these columns: <b>category, name, description, social link, phone</b>. Category names must match yours.</p>
    <div class="field"><label for="csvin">CSV file, up to 5 MB</label><input class="input" id="csvin" type="file" accept=".csv,text/csv"></div>
    <p class="err" id="ierr" hidden></p><div id="iout"></div>
    <div class="actions"><button class="btn navy block" id="go">Import</button><button class="btn ghost block" data-close>Close</button></div>`);
  sheet.querySelector('#go').addEventListener('click', async () => {
    const f = sheet.querySelector('#csvin').files[0];
    const err = sheet.querySelector('#ierr'); err.hidden = true;
    if (!f) { err.textContent = 'Choose a file first'; err.hidden = false; return; }
    if (f.size > 5 * 1024 * 1024) { err.textContent = 'The file is over 5 MB'; err.hidden = false; return; }
    try {
      const r = await api('/api/admin/import', { method: 'POST', body: { csv: await f.text() } });
      sheet.querySelector('#iout').innerHTML = `<div class="notice ok">${icon('check')}<span><b>${r.added} finalists added.</b>${r.skipped.length ? ` ${r.skipped.length} rows skipped:` : ''}</span></div>
        ${r.skipped.length ? `<ul class="hint">${r.skipped.slice(0, 20).map((s) => `<li>Row ${s.row}: ${esc(s.reason)}</li>`).join('')}</ul>` : ''}`;
      done();
    } catch (x) { err.textContent = x.message; err.hidden = false; }
  });
}

// ---------------- voting lock
async function vLock(main) {
  const { settings: s, voting: v } = await api('/api/admin/settings');
  const p = phaseText(v);
  const radio = (name, val, cur, title, ic) => `<label class="mode"><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''}><b>${ic ? icon(ic, 'sm') : ''}${esc(title)}</b></label>`;
  main.innerHTML = `${head('03', 'Voting lock')}
    <div class="lockcard"><div><div class="st">${icon(p.icon)}${esc(p.title)}</div><p>${esc(p.sub)}</p></div></div>
    <form id="lockf">
      <div class="panel"><h2>Lock mode</h2>
        <div class="modes mt16">
          ${radio('lock_mode', 'auto', s.lock_mode, 'Automatic, follows the dates', 'clock')}
          ${radio('lock_mode', 'locked', s.lock_mode, 'Locked', 'lock')}
          ${radio('lock_mode', 'open', s.lock_mode, 'Open now', 'unlock')}
        </div>
      </div>
      <div class="panel"><h2>Dates (SAST)</h2>
        <div class="form-grid two mt16">
          <div class="field"><label for="opens">Voting opens</label><input class="input" type="datetime-local" id="opens" name="opens_at" value="${toInput(s.opens_at)}"></div>
          <div class="field"><label for="closes">Voting closes</label><input class="input" type="datetime-local" id="closes" name="closes_at" value="${toInput(s.closes_at)}"></div>
        </div>
      </div>
      <div class="panel"><h2>Results on the public site</h2>
        <div class="modes mt16">
          ${radio('results_visibility', 'hidden', s.results_visibility, 'Hidden', 'eyeOff')}
          ${radio('results_visibility', 'top3', s.results_visibility, 'Top 3, no counts', 'trophy')}
          ${radio('results_visibility', 'live', s.results_visibility, 'Live counts', 'eye')}
        </div>
      </div>
      <div class="panel"><h2>Event name</h2><div class="form-grid mt12">${fld('event_name', 'Name', s.event_name, { required: true })}</div></div>
      <div class="save-bar"><button class="btn navy" type="submit">Save changes</button><span class="err" id="lerr2" hidden></span></div>
    </form>`;
  $('#lockf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    const go = async () => {
      try {
        await api('/api/admin/settings', { method: 'PUT', body: { ...d, opens_at: fromInput(d.opens_at), closes_at: fromInput(d.closes_at) } });
        toast('Saved'); vLock(main);
      } catch (x) { const el = $('#lerr2'); el.textContent = x.message; el.hidden = false; }
    };
    if (d.lock_mode === 'open' && s.lock_mode !== 'open') confirmSheet('Open voting now?', "Voters can start right away, and you can't edit finalists after this.", 'Open voting', go);
    else go();
  });
}

// ---------------- votes and flags
async function vVotes(main, filter = {}) {
  const qs = new URLSearchParams(filter).toString();
  const r = await api(`/api/admin/votes${qs ? `?${qs}` : ''}`);
  S.flags = r.flags.length;
  main.innerHTML = `${head('04', 'Votes and flags')}
    <div class="panel"><div class="panel-head"><div><h2>Flags (${r.flags.length})</h2></div></div>
      ${r.flags.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Connection</th><th>Category</th><th class="num">Votes</th><th>Last vote</th><th></th></tr></thead><tbody>
        ${r.flags.map((f) => `<tr><td class="mono">${esc(f.ip_hash.slice(0, 10))}</td><td>${esc(f.category)}</td><td class="num num">${f.n}</td><td>${esc(fmtShort(f.last))}</td><td><button class="btn line sm" data-ip="${esc(f.ip_hash)}">Show votes</button></td></tr>`).join('')}
      </tbody></table></div>` : ''}
    </div>
    <div class="panel"><div class="panel-head"><div><h2>${filter.ip ? `Votes from connection ${esc(filter.ip.slice(0, 10))}` : 'Latest votes'}</h2></div>
      <div class="row-tools">${filter.ip ? '<button class="btn line sm" id="clr">Show all</button>' : ''}</div></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>Time</th><th>Category</th><th>Finalist</th><th>Voter</th><th>Connection</th><th>Device</th><th>Status</th><th></th></tr></thead><tbody>
      ${r.votes.map((v) => `<tr><td>${esc(fmtShort(v.created_at))}</td><td>${esc(v.category)}</td><td>${esc(v.nominee)}</td><td class="mono">${esc(v.voter)}</td><td class="mono">${esc((v.ip_hash || '').slice(0, 10))}</td><td>${esc(v.ua_family || '')}</td>
        <td>${v.status === 'valid' ? '<span class="pill ok">Counted</span>' : `<span class="pill bad" title="${esc(v.void_reason || '')}">Removed</span>`}</td>
        <td>${v.status === 'valid' ? `<button class="btn line sm" data-void="${v.id}">Remove</button>` : `<button class="btn ghost sm" data-restore="${v.id}">${icon('undo', 'sm')}Restore</button>`}</td></tr>`).join('') || '<tr><td colspan="8" class="hint">No votes yet</td></tr>'}
      </tbody></table></div>
    </div>`;
  setActive();
  const again = () => vVotes(main, filter);
  main.querySelectorAll('[data-ip]').forEach((b) => b.addEventListener('click', () => vVotes(main, { ip: b.dataset.ip })));
  $('#clr')?.addEventListener('click', () => vVotes(main));
  const reasonSheet = (id, restore) => formSheet(restore ? 'Restore this vote?' : 'Remove this vote?',
    fld('reason', 'Reason', '', { required: true, max: 200 }), restore ? 'Restore vote' : 'Remove vote',
    async (d) => { await api(`/api/admin/votes/${id}/${restore ? 'restore' : 'void'}`, { method: 'POST', body: d }); toast(restore ? 'Vote restored' : 'Vote removed'); again(); });
  main.querySelectorAll('[data-void]').forEach((b) => b.addEventListener('click', () => reasonSheet(b.dataset.void, false)));
  main.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', () => reasonSheet(b.dataset.restore, true)));
}

// ---------------- payments (EFT, matched by hand in the bank app)
const PAY_TABS = [['pending', 'Waiting'], ['approved', 'Counted'], ['rejected', 'Not counted'], ['cancelled', 'Cancelled by voter']];

async function vPayments(main, filter = { status: 'pending' }) {
  const qs = new URLSearchParams(filter).toString();
  const [r, st] = await Promise.all([api(`/api/admin/orders?${qs}`), api('/api/admin/settings')]);
  const s = st.settings;
  S.pending = r.counts.pending || 0;
  const searching = Boolean(filter.ref);
  const actions = (o) => {
    if (o.status === 'pending') return `<button class="btn gold sm" data-approve="${o.id}">${icon('check', 'sm')}Approve</button><button class="btn line sm" data-reject="${o.id}">Reject</button>`;
    if (o.status === 'approved') return `<button class="btn ghost sm" data-reverse="${o.id}">${icon('undo', 'sm')}Reverse</button>`;
    return '';
  };
  const pill = { pending: '<span class="pill gold">Waiting</span>', approved: '<span class="pill ok">Counted</span>', rejected: '<span class="pill bad">Not counted</span>', cancelled: '<span class="pill">Cancelled</span>' };
  main.innerHTML = `${head('05', 'Payments')}
    ${s.paid_mode === 'on' ? '' : `<div class="lockcard"><div><div class="st">${icon('lock')}Paid votes are off</div><p>Voters only see the free vote. Switch paid votes on in the bank account settings below.</p></div></div>`}
    <div class="panel"><div class="panel-head"><div><h2>${searching ? `Search: ${esc(filter.ref)}` : 'Payments'}</h2></div>
      <form class="row-tools" id="refsearch"><input class="input sm" name="ref" placeholder="Reference, e.g. ET7K3Q9A" value="${esc(filter.ref || '')}" maxlength="12" autocomplete="off" aria-label="Search by reference"><button class="btn line sm" type="submit">${icon('search', 'sm')}Find</button></form></div>
      <div class="tabs" role="tablist">${PAY_TABS.map(([k, l]) => `<button type="button" role="tab" class="tab" data-tab="${k}" aria-selected="${!searching && filter.status === k}">${esc(l)}<span>${fmtNum(r.counts[k] || 0)}</span></button>`).join('')}</div>
      <div class="table-wrap"><table class="t paycards"><thead><tr><th>Time</th><th>Reference</th><th class="num">Amount</th><th class="num">Votes</th><th>Finalist</th><th>Category</th><th>Status</th><th></th></tr></thead><tbody>
      ${r.orders.map((o) => `<tr><td data-l="Time">${esc(fmtShort(o.created_at))}</td><td class="c-ref"><b class="ref">${esc(o.ref)}</b></td><td class="num c-amt" data-l="Amount">${rand(o.amount_cents / 100)}</td><td class="num" data-l="Votes">${o.votes}</td><td data-l="Finalist">${esc(o.nominee)}</td><td data-l="Category">${esc(o.category)}</td>
        <td data-l="Status">${pill[o.status] || esc(o.status)}${o.note ? `<div class="why">${esc(o.note)}</div>` : ''}${o.decided_by && o.decided_by !== 'voter' ? `<div class="why">${esc(o.decided_by)}</div>` : ''}</td>
        <td class="c-act"><div class="row-tools">${actions(o)}</div></td></tr>`).join('') || `<tr><td colspan="8" class="hint">${searching ? 'No payment with that reference' : 'Nothing here'}</td></tr>`}
      </tbody></table></div>
    </div>
    <form class="panel" id="payf"><h2>Bank account for boosts</h2>
      <div class="modes two mt16">
        <label class="mode"><input type="radio" name="paid_mode" value="off" ${s.paid_mode !== 'on' ? 'checked' : ''}><b>${icon('lock', 'sm')}Paid votes off</b></label>
        <label class="mode"><input type="radio" name="paid_mode" value="on" ${s.paid_mode === 'on' ? 'checked' : ''}><b>${icon('wallet', 'sm')}Paid votes on</b></label>
      </div>
      <div class="form-grid two mt16">
        ${fld('bank_name', 'Bank', s.bank_name, { max: 40 })}
        ${fld('bank_holder', 'Account name', s.bank_holder, { max: 60 })}
        ${fld('bank_account', 'Account number', s.bank_account, { max: 30 })}
        ${fld('bank_branch', 'Branch code', s.bank_branch, { max: 12 })}
        ${fld('bank_type', 'Account type (optional)', s.bank_type, { max: 30 })}
      </div>
      <div class="save-bar"><button class="btn navy" type="submit">Save bank account</button><span class="err" id="perr" hidden></span></div>
    </form>`;
  setActive();
  const again = () => vPayments(main, filter);
  main.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => vPayments(main, { status: b.dataset.tab })));
  $('#refsearch').addEventListener('submit', (e) => { e.preventDefault(); const ref = e.target.ref.value.trim(); vPayments(main, ref ? { ref } : { status: 'pending' }); });
  const find = (id) => r.orders.find((o) => String(o.id) === String(id));
  main.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () => {
    const o = find(b.dataset.approve);
    confirmSheet(`Approve ${o.ref}?`, `${rand(o.amount_cents / 100)} received in the bank app with reference ${o.ref}. This adds ${o.votes} votes for ${o.nominee}.`, `Approve and add ${o.votes} votes`,
      async () => { await api(`/api/admin/orders/${o.id}`, { method: 'POST', body: { action: 'approve' } }); toast(`${o.votes} votes added for ${o.nominee}`); again(); });
  }));
  const reasonSheet = (o, action) => formSheet(action === 'reverse' ? `Reverse ${o.ref}?` : `Reject ${o.ref}?`,
    fld('note', 'Reason', '', { required: true, max: 200, placeholder: action === 'reverse' ? 'Payment bounced' : 'No payment with this reference' }),
    action === 'reverse' ? `Remove ${o.votes} votes` : 'Reject payment',
    async (d) => { await api(`/api/admin/orders/${o.id}`, { method: 'POST', body: { action, note: d.note } }); toast(action === 'reverse' ? 'Votes removed' : 'Payment rejected'); again(); });
  main.querySelectorAll('[data-reject]').forEach((b) => b.addEventListener('click', () => reasonSheet(find(b.dataset.reject), 'reject')));
  main.querySelectorAll('[data-reverse]').forEach((b) => b.addEventListener('click', () => reasonSheet(find(b.dataset.reverse), 'reverse')));
  $('#payf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    try { await api('/api/admin/settings', { method: 'PUT', body: d }); toast('Saved'); again(); } catch (x) { const el = $('#perr'); el.textContent = x.message; el.hidden = false; }
  });
}

// ---------------- graphics
let logoData = '';
let fontData = '';
async function fontUrl() {
  if (fontData) return fontData;
  const blob = await fetch('/fonts/archivo-latin.woff2').then((r) => r.blob());
  fontData = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  return fontData;
}
async function logo() {
  if (logoData) return logoData;
  const blob = await fetch('/img/logo-banner.webp').then((r) => r.blob());
  logoData = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  return logoData;
}
const x = (s) => esc(s);

function graphicSvg({ mode, cat, event, voting, logoUrl, fontSrc, paid = false }) {
  const W = 1080;
  const all = cat.nominees;
  const list = mode === 'leaders' ? all.slice(0, 5) : all.slice(0, 20);
  const extra = mode === 'leaders' ? 0 : all.length - list.length;
  const title = mode === 'leaders' ? 'Leading the vote' : 'The finalists';
  const max = Math.max(1, ...list.map((n) => n.votes || 0));
  const top = 420;
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  let rows;
  if (mode === 'leaders' || list.length <= 6) {
    const rowH = mode === 'leaders' ? 104 : 88;
    rows = list.map((n, i) => {
      const y = top + i * rowH;
      const gold = mode !== 'leaders' || i === 0;
      const bar = mode === 'leaders' ? `<rect x="150" y="${y + 52}" width="780" height="10" rx="5" fill="#1b2850"/><rect x="150" y="${y + 52}" width="${Math.max(10, Math.round(780 * (n.votes || 0) / max))}" height="10" rx="5" fill="${i === 0 ? '#f2b705' : '#5b6fa8'}"/>` : '';
      const right = mode === 'leaders' ? `<text x="930" y="${y + 36}" text-anchor="end" font-weight="600" font-size="30" fill="#c5cbe0">${x(String(n.share ?? 0))}%</text>` : '';
      return `<g><rect x="90" y="${y}" width="44" height="44" rx="6" fill="${gold ? '#f2b705' : '#1b2850'}"/>
      <text x="112" y="${y + 31}" text-anchor="middle" font-weight="600" font-size="24" fill="${gold ? '#0b1530' : '#ffffff'}">${i + 1}</text>
      <text x="150" y="${y + 34}" font-weight="600" font-size="34" fill="#ffffff">${x(cut(n.display_name, 34))}</text>${right}${bar}</g>`;
    }).join('');
  } else {
    // 7+ finalists: first 20 in two columns, filled top to bottom, then left to right
    const perCol = Math.ceil(list.length / 2);
    const rowH = Math.min(72, Math.floor(510 / perCol));
    const box = Math.min(40, rowH - 14);
    const fs = Math.min(28, Math.round(rowH * 0.5));
    rows = list.map((n, i) => {
      const col = i < perCol ? 0 : 1;
      const cx = col ? 555 : 90;
      const y = top + (i % perCol) * rowH;
      return `<g><rect x="${cx}" y="${y}" width="${box}" height="${box}" rx="5" fill="#f2b705"/>
      <text x="${cx + box / 2}" y="${y + box / 2 + fs * 0.36}" text-anchor="middle" font-weight="600" font-size="${Math.round(box * 0.5)}" fill="#0b1530">${i + 1}</text>
      <text x="${cx + box + 14}" y="${y + box / 2 + fs * 0.36}" font-weight="600" font-size="${fs}" fill="#ffffff">${x(cut(n.display_name, Math.floor(380 / (fs * 0.55))))}</text></g>`;
    }).join('');
  }
  const nameSize = cat.name.length > 26 ? 60 : 76;
  const day = (iso) => new Intl.DateTimeFormat('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'long' }).format(new Date(iso));
  const when = voting.phase === 'open' ? (voting.closesAt ? `Vote now · closes ${day(voting.closesAt)}` : 'Voting is open now')
    : voting.phase === 'closed' ? 'Voting has closed'
      : voting.opensAt && new Date(voting.opensAt) > new Date(voting.now) ? `Voting opens ${day(voting.opensAt)}` : 'Voting opens soon';
  const foot = mode === 'leaders' ? (paid ? 'Vote free · boost 10 votes for R35' : 'Vote free · one vote per category') : extra > 0 ? `And ${extra} more on the voting site` : (paid && voting.phase === 'open' ? 'Vote free or boost 10 votes for R35' : when);
  return `<svg class="eg" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">
    <defs><style>@font-face{font-family:A;src:url(${fontSrc}) format('woff2');font-weight:100 900;font-stretch:62% 125%}.eg text{font-family:A,sans-serif}</style></defs>
    <rect width="${W}" height="${W}" fill="#0b1530"/>
    <image href="${logoUrl}" xlink:href="${logoUrl}" x="90" y="70" width="250" height="101"/>
    <text x="990" y="128" text-anchor="end" font-weight="600" font-size="24" fill="#9aa3c0">${x(event)}</text>
    <text x="90" y="259" font-weight="500" font-size="30" fill="#c5cbe0">${x(title)}</text>
    <text x="90" y="${226 + 48 + nameSize + 16}" font-weight="600" font-stretch="115%" font-size="${nameSize}" fill="#ffffff">${x(cat.name)}</text>
    ${rows}
    <line x1="90" x2="990" y1="960" y2="960" stroke="rgba(255,255,255,.14)"/>
    <text x="90" y="1010" font-size="28" fill="#f2b705" font-weight="600">${x(foot)}</text>
    <text x="990" y="1010" text-anchor="end" font-size="26" fill="#c5cbe0">Vote on the Etwatwa TV Awards site</text>
  </svg>`;
}

async function vGraphics(main) {
  const [o, cats] = await Promise.all([api('/api/admin/overview'), api('/api/admin/categories')]);
  const resById = new Map(o.results.map((c) => [c.id, c]));
  main.innerHTML = `${head('05', 'Facebook graphics')}
    <div class="gfx">
      <div class="panel form-grid">
        <div class="field"><label for="gcat">Category</label><select class="input" id="gcat">${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="gmode">Image</label><select class="input" id="gmode"><option value="finalists">The finalists</option><option value="leaders">Leading the vote</option></select></div>
        <button class="btn gold block" id="gdl">${icon('download')}Download PNG</button>
      </div>
      <div class="preview" id="gprev"></div>
    </div>`;
  const [logoUrl, fontSrc] = await Promise.all([logo(), fontUrl()]);
  let svg = '';
  const draw = () => {
    const id = Number($('#gcat').value);
    const mode = $('#gmode').value;
    const cat = mode === 'leaders' ? resById.get(id) : cats.find((c) => c.id === id);
    svg = graphicSvg({ mode, cat: cat || { name: '', nominees: [] }, event: o.settings.event_name, voting: o.voting, logoUrl, fontSrc, paid: o.settings.paid_mode === 'on' && Boolean(o.settings.bank_account) });
    $('#gprev').innerHTML = svg;
  };
  $('#gcat').addEventListener('change', draw);
  $('#gmode').addEventListener('change', draw);
  draw();
  $('#gdl').addEventListener('click', async () => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
      c.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      c.toBlob((b) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = `etwatwa-${$('#gmode').value}-${$('#gcat').selectedOptions[0].textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, 'image/png');
    };
    img.src = url;
  });
}

// ---------------- audit
const ACTIONS = { 'admin.login': 'Signed in', 'category.create': 'Added category', 'category.update': 'Edited category', 'category.move': 'Moved category', 'category.delete': 'Deleted category', 'nominee.create': 'Added finalist', 'nominee.update': 'Edited finalist', 'nominee.delete': 'Removed finalist', 'nominee.import': 'Imported CSV', 'settings.update': 'Changed settings', 'vote.void': 'Removed vote', 'vote.restore': 'Restored vote', 'results.export': 'Exported results', 'order.approve': 'Approved payment', 'order.reject': 'Rejected payment', 'order.reverse': 'Reversed payment' };

function detailText(a) {
  const d = a.detail || {};
  if (a.action === 'settings.update') return Object.entries(d).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v.before || '—'} → ${v.after || '—'}`).join(' · ');
  if (d.ref) return `${d.ref} · R${d.rand} · ${d.votes} votes${d.reason ? ` · ${d.reason}` : ''}`;
  if (d.reason) return `Reason: ${d.reason}`;
  if (d.name) return d.name;
  if (a.action === 'nominee.import') return `${d.added} added, ${d.skipped} skipped`;
  if (d.after?.name) return d.after.name;
  if (d.after?.display_name) return d.after.display_name;
  if (d.dir) return `Moved ${d.dir}`;
  return '';
}

async function vAudit(main) {
  const rows = await api('/api/admin/audit');
  main.innerHTML = `${head('06', 'Audit log')}
    <div class="panel"><div class="table-wrap"><table class="t"><thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead><tbody>
    ${rows.map((a) => `<tr><td>${esc(fmtShort(a.at))}</td><td class="mono">${esc(a.actor)}</td><td>${esc(ACTIONS[a.action] || a.action)}</td><td>${esc(detailText(a))}</td></tr>`).join('') || '<tr><td colspan="4" class="hint">Nothing yet</td></tr>'}
    </tbody></table></div></div>`;
}

const VIEWS = { overview: vOverview, finalists: vFinalists, lock: vLock, payments: vPayments, votes: vVotes, graphics: vGraphics, audit: vAudit };

async function start() {
  try {
    const me = await api('/api/admin/me');
    S.me = me; S.csrf = me.csrf;
  } catch { return renderLogin(); }
  shell();
  window.onhashchange = route;
  route();
}

start();
