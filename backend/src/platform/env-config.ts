import Database from 'better-sqlite3';

export type LoadBalancingStrategy = 'weighted_least_loaded' | 'round_robin' | 'resource_aware';

export interface EnvConfig {
  port: number;
  nodeEnv: string;
  backendUrl: string;
  corsOrigin: string;
  jwtSecret: string;
  qaWorkspacePath: string;
  autoSyncQa: boolean;
  artifactRetentionDays: number;
  defaultTimeoutMs: number;
  maxGlobalParallel: number;
  loadBalancingStrategy: LoadBalancingStrategy;
}

export interface PlatformSettings {
  max_global_parallel: number;
  artifact_retention_days: number;
  default_timeout_ms: number;
  qa_workspace_path: string;
  auto_sync_qa: boolean;
  load_balancing_strategy: LoadBalancingStrategy;
}

export function resolveCorsOrigin(raw: string | undefined): string | string[] {
  const trimmed = (raw || '*').trim();
  if (!trimmed || trimmed === '*') return '*';
  const origins = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  if (origins.length === 0) return '*';
  if (origins.includes('*')) return '*';
  const expanded = new Set<string>();
  for (const origin of origins) {
    expanded.add(origin);
    try {
      const parsed = new URL(origin);
      if (parsed.hostname === 'localhost') {
        const paired = new URL(parsed.origin);
        paired.hostname = '127.0.0.1';
        expanded.add(paired.origin);
      } else if (parsed.hostname === '127.0.0.1') {
        const paired = new URL(parsed.origin);
        paired.hostname = 'localhost';
        expanded.add(paired.origin);
      }
    } catch {
      // Non-URL entries are kept as-is without loopback pairing
    }
  }
  const result = Array.from(expanded);
  return result.length === 1 ? result[0] : result;
}

function normalizeStrategy(value: string | undefined): LoadBalancingStrategy {
  if (value === 'round_robin' || value === 'resource_aware' || value === 'weighted_least_loaded') {
    return value;
  }
  return 'weighted_least_loaded';
}

export function getEnvConfig(): EnvConfig {
  return {
    port: parseInt(process.env.PORT || '4000', 10) || 4000,
    nodeEnv: process.env.NODE_ENV || 'development',
    backendUrl: process.env.BACKEND_URL || 'http://localhost:4000',
    corsOrigin: process.env.CORS_ORIGIN || '*',
    jwtSecret: process.env.JWT_SECRET || 'gostate-dev-secret-change-in-production',
    qaWorkspacePath: process.env.QA_WORKSPACE_PATH || '',
    autoSyncQa: process.env.AUTO_SYNC_QA === 'true',
    artifactRetentionDays: Math.max(1, parseInt(process.env.ARTIFACT_RETENTION_DAYS || '30', 10) || 30),
    defaultTimeoutMs: Math.max(5000, parseInt(process.env.DEFAULT_TIMEOUT_MS || '60000', 10) || 60000),
    maxGlobalParallel: Math.max(1, parseInt(process.env.MAX_GLOBAL_PARALLEL || '6', 10) || 6),
    loadBalancingStrategy: normalizeStrategy(process.env.LOAD_BALANCING_STRATEGY),
  };
}

function readSettingMap(db: Database.Database): Map<string, string> {
  try {
    const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
    return new Map(rows.map((r) => [r.key, r.value]));
  } catch {
    return new Map();
  }
}

export function getPlatformSettings(db: Database.Database): PlatformSettings {
  const env = getEnvConfig();
  const map = readSettingMap(db);

  const parseIntSetting = (key: string, fallback: number, min: number, max: number) => {
    const raw = map.get(key);
    if (raw === undefined) return fallback;
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  const autoSyncRaw = map.get('auto_sync_qa');
  const autoSync = autoSyncRaw !== undefined ? autoSyncRaw === 'true' : env.autoSyncQa;

  return {
    max_global_parallel: parseIntSetting('max_global_parallel', env.maxGlobalParallel, 1, 100),
    artifact_retention_days: parseIntSetting('artifact_retention_days', env.artifactRetentionDays, 1, 3650),
    default_timeout_ms: parseIntSetting('default_timeout_ms', env.defaultTimeoutMs, 5000, 600000),
    qa_workspace_path: map.get('qa_workspace_path') ?? env.qaWorkspacePath,
    auto_sync_qa: autoSync,
    load_balancing_strategy: normalizeStrategy(map.get('load_balancing_strategy') ?? env.loadBalancingStrategy),
  };
}

export function updatePlatformSettings(
  db: Database.Database,
  patch: Partial<PlatformSettings>,
): PlatformSettings {
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);

  db.transaction(() => {
    if (patch.max_global_parallel !== undefined) {
      upsert.run('max_global_parallel', String(patch.max_global_parallel));
    }
    if (patch.artifact_retention_days !== undefined) {
      upsert.run('artifact_retention_days', String(patch.artifact_retention_days));
    }
    if (patch.default_timeout_ms !== undefined) {
      upsert.run('default_timeout_ms', String(patch.default_timeout_ms));
    }
    if (patch.qa_workspace_path !== undefined) {
      upsert.run('qa_workspace_path', patch.qa_workspace_path.trim());
    }
    if (patch.auto_sync_qa !== undefined) {
      upsert.run('auto_sync_qa', patch.auto_sync_qa ? 'true' : 'false');
    }
    if (patch.load_balancing_strategy !== undefined) {
      upsert.run('load_balancing_strategy', normalizeStrategy(patch.load_balancing_strategy));
    }
  })();

  return getPlatformSettings(db);
}
