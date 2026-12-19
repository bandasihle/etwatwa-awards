// Clears votes (and optionally finalists) for a clean start. Categories and settings are kept.
//
//   node scripts/wipe-votes.js                       count only, changes nothing
//   node scripts/wipe-votes.js --confirm             delete all votes and boost orders
//   node scripts/wipe-votes.js --confirm --finalists also delete every finalist (before a fresh import)
//   ... --finalists --keep=best-model-of-the-year,best-influencer   keep the finalists of these categories (slugs)
//
// Uses DATABASE_URL when set (production), otherwise the local PGlite database.
// Refuses to run unless voting is locked, so nobody votes while the tables are being cleared.
import { getDb, closeDb } from '../lib/db.js';
import { getSettings, votingState } from '../lib/voting.js';

const confirm = process.argv.includes('--confirm');
const finalists = process.argv.includes('--finalists');
const keepArg = process.argv.find((a) => a.startsWith('--keep='));
const keep = keepArg ? keepArg.slice(7).split(',').map((x) => x.trim()).filter((x) => /^[a-z0-9-]+$/.test(x)) : [];
const db = await getDb();
const one = async (sql) => (await db.query(sql)).rows[0];

try {
  const v = votingState(await getSettings());
  const counts = {
    votes: (await one('select count(*)::int as n from votes')).n,
    voters: (await one('select count(distinct voter_id)::int as n from votes')).n,
    boost_orders: (await one('select count(*)::int as n from vote_orders')).n,
    finalists: (await one('select count(*)::int as n from nominees')).n,
    categories: (await one('select count(*)::int as n from categories')).n,
  };
  console.log(`Database: ${process.env.DATABASE_URL ? 'PRODUCTION (DATABASE_URL)' : 'local'}`);
  console.log(`Voting: ${v.phase} (mode ${v.mode})`);
  console.table(counts);
  if (keep.length) {
    const kept = (await db.query('select c.slug, c.name, count(n.id)::int as finalists from categories c left join nominees n on n.category_id = c.id where c.slug = any($1) group by c.slug, c.name', [keep])).rows;
    console.log('Finalists kept in:'); console.table(kept);
    const missing = keep.filter((k) => !kept.some((r) => r.slug === k));
    if (missing.length) { console.error(`Refused: no category with slug ${missing.join(', ')}`); process.exitCode = 1; }
  }

  if (!confirm) {
    console.log('Nothing changed. Add --confirm to delete.');
  } else if (process.exitCode) {
    console.error('Nothing changed.');
  } else if (v.mode !== 'locked') {
    console.error('Refused: set the voting lock to "Locked" in the admin first.');
    process.exitCode = 1;
  } else {
    // One batch, one connection: Postgres runs it as a single transaction, so it all happens or none of it does.
    const detail = JSON.stringify({ ...counts, finalists_deleted: finalists, kept: keep }).replace(/'/g, "''");
    await db.exec(`begin;
      delete from vote_orders;
      delete from votes;
      ${finalists ? `delete from nominees where category_id not in (select id from categories where slug in (${keep.map((k) => `'${k}'`).join(',') || "''"}));` : ''}
      insert into audit_log(actor, action, target, detail) values ('script', 'votes.wipe', null, '${detail}'::jsonb);
      commit;`);
    console.log(`Deleted ${counts.votes} votes and ${counts.boost_orders} boost orders${finalists ? ` and finalists${keep.length ? ` (kept ${keep.join(', ')})` : ''}` : ''}. Categories and settings kept.`);
  }
} finally {
  await closeDb();
}
