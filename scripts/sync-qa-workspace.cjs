const path = require('node:path');
const fs = require('node:fs');

const distDb = path.resolve(__dirname, '..', 'backend', 'dist', 'db', 'schema.js');
const distSync = path.resolve(__dirname, '..', 'backend', 'dist', 'modules', 'qa-hub', 'qa-sync.service.js');

if (!fs.existsSync(distDb) || !fs.existsSync(distSync)) {
  console.error('[sync-qa-workspace] Build do backend não encontrado. Execute: npm.cmd run build --prefix backend');
  process.exit(1);
}

const { getDb } = require(distDb);
const { syncQaWorkspace } = require(distSync);

const workspacePathArg = process.argv[2] || process.env.QA_WORKSPACE_PATH || undefined;
const db = getDb();

try {
  const result = syncQaWorkspace(db, { workspacePath: workspacePathArg });
  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  console.error('[sync-qa-workspace] Erro:', err && err.message ? err.message : err);
  process.exit(1);
} finally {
  try { db.close(); } catch {}
}
