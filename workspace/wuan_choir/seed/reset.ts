import { dropSchema, ensureSchema, openDatabase } from '../server/db.js';
import { seedDatabase } from './seed.js';

const db = openDatabase();
try {
  dropSchema(db);
  ensureSchema(db);
  seedDatabase(db);
  const counts = {
    members: (db.prepare('SELECT COUNT(*) AS n FROM members').get() as unknown as { n: number }).n,
    songs: (db.prepare('SELECT COUNT(*) AS n FROM songs').get() as unknown as { n: number }).n,
    rehearsals: (db.prepare('SELECT COUNT(*) AS n FROM rehearsals').get() as unknown as { n: number }).n,
    accounts: (db.prepare('SELECT COUNT(*) AS n FROM users').get() as unknown as { n: number }).n
  };
  console.log(
    `[wuan-choir] database reset: ${counts.members} members, ${counts.songs} songs, ${counts.rehearsals} rehearsals, ${counts.accounts} accounts`
  );
} finally {
  db.close();
}
