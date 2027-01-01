/**
 * CLI restore: replaces the live database with a backup file.
 * Stop the LittleHome server before running this.
 *
 *   npm run restore -- data/backups/littlehome-2026-12-31T12-00-00-000Z.db
 */
import 'dotenv/config';
import { copyFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { dataDir } from '../db.js';

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: npm run restore -- <path-to-backup.db>');
  process.exit(1);
}

function resolveBackup(input: string): string {
  if (existsSync(input)) return resolve(input);
  const inBackups = join(dataDir(), 'backups', input);
  if (existsSync(inBackups)) return inBackups;
  throw new Error(`Backup not found: ${input}`);
}

const source = resolveBackup(arg);
// Validate the backup before touching anything.
const probe = new Database(source, { readonly: true });
const table = probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get();
const userCount = table ? (probe.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c : 0;
probe.close();
if (!table) {
  console.error('That file is not a LittleHome database.');
  process.exit(1);
}

const target = join(dataDir(), 'littlehome.db');

// Safety copy of the current database before overwriting it.
if (existsSync(target)) {
  const safety = join(dataDir(), 'backups', `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  copyFileSync(target, safety);
  console.log(`Current database saved as: ${safety}`);
}

for (const suffix of ['-wal', '-shm']) {
  const f = `${target}${suffix}`;
  if (existsSync(f)) rmSync(f);
}
copyFileSync(source, target);
console.log(`Restored ${source} → ${target} (${userCount} account(s) in the backup).`);
console.log(`Files on disk: ${readdirSync(join(dataDir(), 'uploads')).length} upload(s) were kept as-is.`);
