// Imports finalists from a CSV (category,name,description,social_link,phone), creating any category that doesn't exist.
//
//   node scripts/import-finalists.js docs/finalists-import-2.csv             preview only, changes nothing
//   node scripts/import-finalists.js docs/finalists-import-2.csv --confirm   import
//
// Production: set DATABASE_URL and the production DATA_KEY, SESSION_SECRET and VOTER_SECRET, so finalists'
// phone numbers are encrypted with the key the live site uses. Refuses to run unless voting is locked.
import fs from 'node:fs';
import { getDb, closeDb } from '../lib/db.js';
import { getSettings, votingState } from '../lib/voting.js';
import { encrypt } from '../lib/crypto.js';
import { parseCsv } from '../lib/routes/admin.js';
import { CATEGORIES } from '../lib/seed.js';

const file = process.argv[2];
const confirm = process.argv.includes('--confirm');
if (!file || !fs.existsSync(file)) { console.error('Give the CSV file path'); process.exit(1); }
if (process.env.DATABASE_URL && !process.env.DATA_KEY) { console.error('Refused: set the production DATA_KEY so phone numbers stay readable on the live site'); process.exit(1); }

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'category';
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const httpsOrEmpty = (v) => { try { const u = new URL(clean(v, 300)); return u.protocol === 'https:' ? u.toString() : ''; } catch { return ''; } };
const phoneEnc = (v) => { const s = clean(v, 30); return /^\+?[0-9 ()-]{9,20}$/.test(s) ? encrypt(s.replace(/[^\d+]/g, '')) : null; };

const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
if (rows.length && /categor/i.test(rows[0][0] || '')) rows.shift();

const db = await getDb();
const q = async (sql, p) => (await db.query(sql, p)).rows;
try {
  const v = votingState(await getSettings());
  console.log(`Database: ${process.env.DATABASE_URL ? 'PRODUCTION (DATABASE_URL)' : 'local'} · voting ${v.phase} (mode ${v.mode})`);
  const cats = await q('select id, slug, name from categories');
  // Match on the visible name only: admins rename categories, so a slug can belong to a different category now.
  const find = (name) => { const k = name.trim().toLowerCase(); return cats.find((c) => c.name.trim().toLowerCase() === k); };
  const byCat = new Map();
  for (const r of rows) { const c = clean(r[0], 80); if (c && clean(r[1], 80)) byCat.set(c, (byCat.get(c) || 0) + 1); }
  const plan = [...byCat].map(([name, n]) => ({ category: name, finalists: n, exists: Boolean(find(name)) }));
  console.table(plan);

  if (!confirm) { console.log('Nothing changed. Add --confirm to import.'); }
  else if (v.mode !== 'locked') { console.error('Refused: set the voting lock to "Locked" in the admin first.'); process.exitCode = 1; }
  else {
    let added = 0; let skipped = 0; let created = 0;
    let sort = (await q('select coalesce(max(sort), 0)::int as m from categories'))[0].m;
    for (const name of byCat.keys()) {
      if (find(name)) continue;
      const seed = CATEGORIES.find((c) => c[1].toLowerCase() === name.toLowerCase());
      let slug = seed ? seed[0] : slugify(name);
      if (cats.some((c) => c.slug === slug)) slug = `${slug}-${Date.now().toString(36)}`;
      const [c] = await q('insert into categories(slug, name, blurb, sort) values ($1, $2, $3, $4) returning id, slug, name', [slug, name, seed ? seed[2] : '', ++sort]);
      cats.push(c); created++;
    }
    for (const r of rows) {
      const cat = find(clean(r[0], 80)); const name = clean(r[1], 80);
      if (!cat || !name) { skipped++; continue; }
      if ((await q('select 1 from nominees where category_id = $1 and lower(display_name) = lower($2)', [cat.id, name])).length) { skipped++; continue; }
      const m = (await q('select coalesce(max(sort), 0)::int as m from nominees where category_id = $1', [cat.id]))[0].m;
      await q('insert into nominees(category_id, display_name, tagline, social_url, phone_enc, sort) values ($1, $2, $3, $4, $5, $6)',
        [cat.id, name, clean(r[2], 80), httpsOrEmpty(r[3]), phoneEnc(r[4]), m + 1]);
      added++;
    }
    await q("insert into audit_log(actor, action, target, detail) values ('script', 'nominee.import', null, $1)", [JSON.stringify({ added, skipped, categories_created: created, file: file.split(/[\\/]/).pop() })]);
    console.log(`Imported ${added} finalists, skipped ${skipped}, created ${created} categories.`);
  }
} finally {
  await closeDb();
}
