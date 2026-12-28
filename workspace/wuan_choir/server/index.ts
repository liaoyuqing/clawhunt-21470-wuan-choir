import { ensureSchema, openDatabase } from './db.js';
import { createApp } from './app.js';
import { seedIfEmpty } from '../seed/seed.js';

const db = openDatabase();
ensureSchema(db);
if (seedIfEmpty(db)) {
  console.log('[wuan-choir] seed applied');
}

const app = createApp(db);
const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, () => {
  console.log(`[wuan-choir] ready on port ${port}`);
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
