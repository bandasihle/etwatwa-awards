// Runs migrations (and seeds the 22 categories + default settings on an empty database).
import { getDb, closeDb } from '../lib/db.js';
await getDb();
console.log('Database is up to date');
await closeDb();
