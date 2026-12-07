// Adds the sample finalists to an empty database (demo only).
process.env.SEED_SAMPLE = '1';
const { getDb, closeDb } = await import('../lib/db.js');
await getDb();
console.log('Seeded');
await closeDb();
