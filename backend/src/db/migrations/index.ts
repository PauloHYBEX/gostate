import Database from 'better-sqlite3';
import { CORE_MIGRATIONS, EXTRA_MIGRATIONS, repairIntegrationEventsMigration } from './core-migrations';
import { applyFeatureMigrations } from './feature-migrations';

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version INTEGER NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const applied = db
    .prepare('SELECT version FROM migrations')
    .all()
    .map((r) => (r as { version: number }).version);

  for (const migration of [...CORE_MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (!applied.includes(migration.version)) {
      db.exec(migration.sql);
      db.prepare('INSERT INTO migrations (version) VALUES (?)').run(migration.version);
      console.log(`[DB] Migration v${migration.version} applied`);
    }
  }

  for (const migration of [...EXTRA_MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (!applied.includes(migration.version)) {
      try {
        db.exec(migration.sql);
        db.prepare('INSERT INTO migrations (version) VALUES (?)').run(migration.version);
        console.log(`[DB] Migration v${migration.version} applied`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[DB] ERROR: Migration v${migration.version} failed (non-fatal): ${msg}`);
      }
    }
  }

  if (!applied.includes(13)) {
    repairIntegrationEventsMigration(db);
  }

  applyFeatureMigrations(db, applied);
}
