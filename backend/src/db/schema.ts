import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { runMigrations } from './migrations';
import { runSeeds } from './seeds';

const DB_DIR = path.join(__dirname, '..', '..', 'data');
const DB_PATH = process.env.GOSTATE_DB_PATH || path.join(DB_DIR, 'gostate.db');

if (DB_PATH !== ':memory:') {
  const parentDir = path.dirname(DB_PATH);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
}

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!_db) {
    const candidate = new Database(DB_PATH, { fileMustExist: false });
    try {
      candidate.pragma('journal_mode = WAL');
      candidate.pragma('foreign_keys = OFF');
      candidate.pragma('busy_timeout = 5000');
      candidate.pragma('wal_autocheckpoint = 1000');
      candidate.pragma('cache_size = -32000');
      candidate.pragma('temp_store = MEMORY');
      candidate.pragma('mmap_size = 134217728');
      runMigrations(candidate);
      runSeeds(candidate);
      candidate.pragma('foreign_keys = ON');
      _db = candidate;
    } catch (error) {
      candidate.close();
      throw error;
    }
  }
  return _db;
}

export function initDb(): Database.Database {
  return getDb();
}
