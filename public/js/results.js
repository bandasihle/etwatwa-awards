import { api, boot, esc, icon, fmtNum, fmtDateTime, $ } from './common.js';

function setPill(text, live) {
  const p = $('#res-no');
  p.textContent = text; p.classList.toggle('live', live); p.hidden = false;
}

(async () => {
  try {
    const [r, a] = await Promise.all([api('/api/results'), boot()]);
    const v = a.state.voting;
    if (r.hidden) {
      setPill(v.phase === 'locked' ? 'Not open yet' : 'Hidden', false);
      $('#res-sub').textContent = 'Vote counts for every category.';
      const locked = v.phase === 'locked';
      $('#res').innerHTML = `<div class="empty-state">
        <div class="ic">${icon(locked ? 'lock' : 'eyeOff')}</div>
        <h2>${locked ? 'Voting hasn\'t opened yet' : 'Results are revealed at the ceremony'}</h2>
        <p>${locked ? (v.opensAt ? `Voting unlocks on ${esc(fmtDateTime(v.opensAt))}. Look through the finalists while you wait.` : 'Look through the finalists while you wait.')
          : 'Etwatwa TV keeps the counts private until the winners are announced, so every finalist has a fair race to the end.'}</p>
        <p class="cta-row"><a class="btn navy" href="/">See the finalists</a></p></div>`;
      return;
    }
    const top3 = r.visibility === 'top3';
    setPill(v.phase === 'closed' ? 'Final' : 'Live', v.phase !== 'closed');
    $('#res-sub').textContent = top3 ? 'The top three in each category, in order. Exact counts are revealed at the ceremony.'
      : v.phase === 'closed' ? 'Voting has closed. These are the final counts.' : 'Counts update as votes come in. Refresh to see the latest.';
    $('#res').innerHTML = `<div class="res-grid">${r.categories.map((c) => {
      const max = Math.max(1, ...c.nominees.map((n) => n.votes || 0));
      return `<section class="res">
        <div class="res-h"><h3>${esc(c.name)}</h3>${top3 ? '' : `<span class="tot">${fmtNum(c.total)} ${c.total === 1 ? 'vote' : 'votes'}</span>`}</div>
        ${c.nominees.map((n, i) => `<div class="bar-row${i === 0 && (top3 || n.votes > 0) ? ' lead' : ''}">
          <span class="rk">${i + 1}</span><span class="nm">${esc(n.display_name)}</span>
          ${top3 ? '<span></span>' : `<span class="ct">${fmtNum(n.votes)} · ${n.share}%</span>
          <span class="track"><span class="fill" data-w="${Math.round(((n.votes || 0) / max) * 100)}"></span></span>`}
        </div>`).join('')}
      </section>`;
    }).join('')}</div>`;
    // Widths set through the CSSOM (inline style attributes are blocked by our CSP).
    $('#res').querySelectorAll('.fill').forEach((f) => { f.style.width = `${f.dataset.w}%`; });
  } catch (e) {
    $('#res').innerHTML = `<p class="err">${esc(e.message)}</p>`;
  }
})();
