/** CLI backup: creates a consistent SQLite snapshot in data/backups. */
import 'dotenv/config';
import { join } from 'node:path';
import { mkdirSync, statSync } from 'node:fs';
import { dataDir, getDb } from '../db.js';

const db = getDb();
// Wait briefly for concurrent writes so a scheduled backup does not fail.
db.pragma('busy_timeout = 10000');
const dir = join(dataDir(), 'backups');
mkdirSync(dir, { recursive: true });
const name = `littlehome-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
const dest = join(dir, name);
db.prepare('VACUUM INTO ?').run(dest);
console.log(`Backup written: ${dest} (${statSync(dest).size} bytes)`);
db.close();
