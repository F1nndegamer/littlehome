/** Server entry point. */
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app.js';
import { dataDir, getDb } from './db.js';
import { startHackatimeScheduler } from './hackatime.js';
import { startReminderScheduler } from './reminders.js';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8787;

if (!existsSync(resolve(process.cwd(), '.env')) && existsSync(resolve(process.cwd(), '.env.local'))) {
  // dotenv/config only reads .env; support .env.local for local development.
  const mod = await import('dotenv');
  mod.config({ path: resolve(process.cwd(), '.env.local') });
}

const db = getDb();
const app = createApp(db);

const server = app.listen(PORT, HOST, () => {
  console.log(`LittleHome listening on http://${HOST}:${PORT}`);
  console.log(`Data directory: ${dataDir()}`);
});

// Automatic Hackatime sync (only accounts that are connected, due and opted in).
startHackatimeScheduler(db);

// Morning, evening and weekly review push reminders (only for opted-in accounts with a device).
startReminderScheduler(db);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      try { db.close(); } catch { /* ignore */ }
      process.exit(0);
    });
  });
}
