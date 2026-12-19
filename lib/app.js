import { send, HttpError, int } from './http.js';
import * as pub from './routes/public.js';
import * as adm from './routes/admin.js';

const routes = [
  ['GET', /^\/api\/state$/, () => pub.state()],
  ['GET', /^\/api\/categories$/, () => pub.categories()],
  ['GET', /^\/api\/categories\/([\w-]{1,100})$/, (req, res, m) => pub.category(m[1])],
  ['GET', /^\/api\/me$/, (req) => pub.me(req)],
  ['POST', /^\/api\/auth\/google$/, (req, res) => pub.authGoogle(req, res)],
  ['POST', /^\/api\/auth\/demo$/, (req, res) => pub.authDemo(req, res)],
  ['POST', /^\/api\/auth\/logout$/, (req, res) => pub.logout(req, res)],
  ['POST', /^\/api\/vote$/, (req) => pub.vote(req)],
  ['GET', /^\/api\/results$/, () => pub.results()],
  ['POST', /^\/api\/orders$/, (req) => pub.createOrder(req)],
  ['POST', /^\/api\/orders\/([A-Za-z0-9]{1,12})\/cancel$/, (req, res, m) => pub.cancelOrder(req, m[1])],

  ['POST', /^\/api\/admin\/login$/, (req, res) => adm.login(req, res)],
  ['POST', /^\/api\/admin\/demo-login$/, (req, res) => adm.demoLogin(req, res)],
  ['POST', /^\/api\/admin\/logout$/, (req, res) => adm.logout(req, res)],
  ['GET', /^\/api\/admin\/me$/, (req) => adm.me(req)],
  ['GET', /^\/api\/admin\/overview$/, (req) => adm.overview(req)],
  ['GET', /^\/api\/admin\/categories$/, (req) => adm.listCategories(req)],
  ['POST', /^\/api\/admin\/categories$/, (req) => adm.createCategory(req)],
  ['PATCH', /^\/api\/admin\/categories\/(\d+)$/, (req, res, m) => adm.updateCategory(req, int(m[1]))],
  ['POST', /^\/api\/admin\/categories\/(\d+)\/move$/, (req, res, m) => adm.moveCategory(req, int(m[1]))],
  ['DELETE', /^\/api\/admin\/categories\/(\d+)$/, (req, res, m) => adm.deleteCategory(req, int(m[1]))],
  ['POST', /^\/api\/admin\/nominees$/, (req) => adm.createNominee(req)],
  ['PUT', /^\/api\/admin\/nominees\/(\d+)$/, (req, res, m) => adm.updateNominee(req, int(m[1]))],
  ['DELETE', /^\/api\/admin\/nominees\/(\d+)$/, (req, res, m) => adm.deleteNominee(req, int(m[1]))],
  ['POST', /^\/api\/admin\/import$/, (req) => adm.importCsv(req)],
  ['GET', /^\/api\/admin\/settings$/, (req) => adm.getSettingsRoute(req)],
  ['PUT', /^\/api\/admin\/settings$/, (req) => adm.putSettings(req)],
  ['GET', /^\/api\/admin\/votes$/, (req, res, m, url) => adm.listVotes(req, url)],
  ['POST', /^\/api\/admin\/votes\/(\d+)\/void$/, (req, res, m) => adm.voidVote(req, int(m[1]))],
  ['POST', /^\/api\/admin\/votes\/(\d+)\/restore$/, (req, res, m) => adm.voidVote(req, int(m[1]), true)],
  ['GET', /^\/api\/admin\/orders$/, (req, res, m, url) => adm.listOrders(req, url)],
  ['POST', /^\/api\/admin\/orders\/(\d+)$/, (req, res, m) => adm.decideOrder(req, int(m[1]))],
  ['GET', /^\/api\/admin\/audit$/, (req) => adm.auditLog(req)],
  ['GET', /^\/api\/admin\/export\.csv$/, (req) => adm.exportCsv(req)],
];

// Cross-site writes are refused: the Origin header (when sent) must match our host.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export async function handle(req, res) {
  const url = new URL(req.url, 'http://local');
  try {
    if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) throw new HttpError(403, 'Cross-site request refused');
    for (const [method, re, fn] of routes) {
      const m = url.pathname.match(re);
      if (!m) continue;
      if (req.method !== method) continue;
      const out = await fn(req, res, m, url);
      if (typeof out === 'string') {
        return send(res, 200, out, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="etwatwa-awards-results.csv"' });
      }
      return send(res, 200, out ?? { ok: true });
    }
    throw new HttpError(404, 'Not found');
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...e.extra });
    console.error('[api]', req.method, url.pathname, e);
    return send(res, 500, { error: 'Something went wrong. Please try again' });
  }
}
