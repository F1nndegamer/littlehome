import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { Express } from 'express';

export async function makeApp() {
  const dir = mkdtempSync(join(tmpdir(), 'littlehome-test-'));
  process.env.LITTLEHOME_DATA_DIR = dir;
  process.env.CALENDAR_BASE_URL = 'http://127.0.0.1:1';
  const { openDb, setDb, resetDataDirCache } = await import('../server/db.js');
  resetDataDirCache();
  const { createApp } = await import('../server/app.js');
  const db = openDb(join(dir, 'test.db'));
  setDb(db);
  const app: Express = createApp(db, { staticDir: join(dir, 'no-static') });
  return { app, db, dir };
}

export async function signedIn(app: Express) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/setup').send({ username: 'finn', password: 'a-good-password', displayName: 'Finn' });
  if (res.status !== 201) throw new Error(`setup failed: ${res.status} ${JSON.stringify(res.body)}`);
  // Trigger user seeding (prompts, dashboard).
  await agent.get('/api/dashboard');
  return agent;
}

/** Minimal 1x1 PNG for upload tests. */
export const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
