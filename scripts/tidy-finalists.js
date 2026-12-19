// Tidies finalist and category names (capital letters) and numbers every finalist 1..N per category, A-Z.
// The number a voter sees is the finalist's position, so after this each finalist keeps a fixed number.
//   node scripts/tidy-finalists.js            preview only
//   node scripts/tidy-finalists.js --confirm  apply
// Refuses to run unless voting is locked: numbers must not move while people vote.
import { getDb, closeDb } from '../lib/db.js';
import { getSettings, votingState } from '../lib/voting.js';

import { tidyName as tidy } from '../lib/names.js';

async function main() {
  const db = await getDb();
  const v = votingState(await getSettings());
  const prod = Boolean(process.env.DATABASE_URL);
  console.log(`Database: ${prod ? 'PRODUCTION (DATABASE_URL)' : 'local'} · voting ${v.phase} (mode ${v.mode})`);
  const cats = (await db.query('select id, name from categories order by sort, id')).rows;
  const noms = (await db.query('select id, category_id, display_name, sort from nominees order by id')).rows;

  const catChanges = cats.filter((c) => tidy(c.name) !== c.name).map((c) => ({ id: c.id, from: c.name, to: tidy(c.name) }));
  const nameChanges = [];
  const sortChanges = [];
  for (const c of cats) {
    const list = noms.filter((n) => n.category_id === c.id).map((n) => ({ ...n, clean: tidy(n.display_name) }));
    list.sort((a, b) => a.clean.localeCompare(b.clean, 'en', { sensitivity: 'base' }) || a.id - b.id);
    list.forEach((n, i) => {
      if (n.clean !== n.display_name) nameChanges.push({ id: n.id, category: tidy(c.name), from: n.display_name, to: n.clean });
      if (n.sort !== i + 1) sortChanges.push({ id: n.id, sort: i + 1 });
    });
  }
  console.log(`\nCategory names to fix: ${catChanges.length}`);
  for (const c of catChanges) console.log(`  ${c.from}  ->  ${c.to}`);
  console.log(`\nFinalist names to fix: ${nameChanges.length}`);
  for (const n of nameChanges) console.log(`  [${n.category}] ${n.from}  ->  ${n.to}`);
  console.log(`\nFinalists to renumber (A-Z, 1..N per category): ${sortChanges.length} of ${noms.length}`);

  if (!process.argv.includes('--confirm')) { console.log('\nNothing changed. Add --confirm to apply.'); await closeDb(); return; }
  if (v.mode !== 'locked') { console.error('\nRefusing: lock voting first (Admin -> Settings).'); await closeDb(); process.exit(1); }

  const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const stmts = [
    ...catChanges.map((c) => `update categories set name = ${lit(c.to)} where id = ${Number(c.id)};`),
    ...nameChanges.map((n) => `update nominees set display_name = ${lit(n.to)} where id = ${Number(n.id)};`),
    ...sortChanges.map((n) => `update nominees set sort = ${Number(n.sort)} where id = ${Number(n.id)};`),
  ];
  const detail = JSON.stringify({ categories: catChanges.length, names: nameChanges.length, renumbered: sortChanges.length });
  // One batch, one connection: Postgres runs it as a single transaction.
  await db.exec(`begin;\n${stmts.join('\n')}\ninsert into audit_log(actor, action, target, detail) values ('script', 'nominee.tidy', null, ${lit(detail)}::jsonb);\ncommit;`);
  console.log(`\nDone: ${catChanges.length} category names, ${nameChanges.length} finalist names, ${sortChanges.length} renumbered.`);
  await closeDb();
}

await main();
