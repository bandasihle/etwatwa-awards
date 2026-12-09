// Mobile menu for the public header.
const top = document.querySelector('.top');
const btn = top?.querySelector('.menu-btn');
if (top && btn) {
  const set = (open) => { top.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-label', open ? 'Close menu' : 'Menu'); };
  btn.addEventListener('click', () => set(!top.classList.contains('open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && top.classList.contains('open')) { set(false); btn.focus(); } });
  document.addEventListener('click', (e) => { if (top.classList.contains('open') && !top.contains(e.target)) set(false); });
  top.querySelectorAll('.nav a').forEach((a) => a.addEventListener('click', () => set(false)));
  matchMedia('(min-width: 720px)').addEventListener('change', (m) => { if (m.matches) set(false); });
}
