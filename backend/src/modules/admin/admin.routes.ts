import { Router } from 'express';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import { authenticate, requireRole, AuthRequest } from '../../shared/middleware/auth';
import { getDb } from '../../db/schema';
import { getPlatformSettings, updatePlatformSettings } from '../../platform/env-config';
import { parsePagination } from '../../platform/pagination';
import { queryCache } from '../../platform/query-cache';
import { getRateLimitTelemetry } from '../../platform/rate-limits';
import { dockerClient } from '../container-runtime/docker-engine.client';
import { isManagedDockerContainer } from '../container-runtime/container-security';
import { getMaskedAiConfig } from '../qa-authoring/application/ai-validator.service';
import { resolveQaWorkspacePath } from '../qa-hub/qa-sync.service';
import { drainExecutionQueue } from '../execution-engine/queue-dispatcher';
import { emitPulseUpdate } from '../stats/pulse.service';
import { getIo } from '../../realtime/gateway';
import { logAudit } from '../../shared/audit';
import { redactSecrets } from '../../shared/utils';

interface UserOverviewRow {
  total: number;
  active: number;
  admins: number;
}

interface AgentOverviewRow {
  total: number;
  online: number;
  busy: number;
  offline: number;
  draining: number;
  active_slots: number;
  max_concurrent: number;
}

interface ExecOverviewRow {
  total: number;
  queued: number;
  running: number;
  passed: number;
  failed: number;
  error: number;
  cancelled: number;
}

interface BatchOverviewRow {
  total: number;
  queued: number;
  running: number;
  completed: number;
}

interface ArtifactAggRow {
  count?: number;
  total?: number;
  total_size_bytes: number;
}

interface QaCountsRow {
  sprints: number;
  specs: number;
  runs: number;
  evidences: number;
}

interface EphemeralAggRow {
  total_ephemeral_runs: number;
  active_ephemeral: number;
}

function summarizeSafePath(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  if (/^[a-z]+:\/\//i.test(rawPath)) {
    const proto = rawPath.split('://')[0].toLowerCase();
    return `${proto}-runtime`;
  }
  const base = path.posix.basename(rawPath.replace(/\\/g, '/'));
  return base || null;
}

const router = Router();
router.use(authenticate);
router.use(requireRole('admin'));

const UpdateSettingsSchema = z.object({
  max_global_parallel: z.number().int().min(1).max(100).optional(),
  artifact_retention_days: z.number().int().min(1).max(3650).optional(),
  default_timeout_ms: z.number().int().min(5000).max(600000).optional(),
  qa_workspace_path: z.string().max(500).optional(),
  auto_sync_qa: z.boolean().optional(),
  load_balancing_strategy: z.enum(['weighted_least_loaded', 'round_robin', 'resource_aware']).optional(),
});

router.get('/overview', async (_req: AuthRequest, res) => {
  const db = getDb();

  const dbAgg = queryCache.getOrSet('admin:overview', 5000, () => {
    const users = db
      .prepare(
        `
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END), 0) AS active,
        COALESCE(SUM(CASE WHEN role = 'admin' AND active = 1 THEN 1 ELSE 0 END), 0) AS admins
      FROM users
    `,
      )
      .get() as UserOverviewRow;

    const agents = db
      .prepare(
        `
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END), 0) AS online,
        COALESCE(SUM(CASE WHEN status = 'busy' THEN 1 ELSE 0 END), 0) AS busy,
        COALESCE(SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END), 0) AS offline,
        COALESCE(SUM(CASE WHEN COALESCE(draining, 0) = 1 THEN 1 ELSE 0 END), 0) AS draining,
        COALESCE(SUM(CASE WHEN status IN ('online','busy') THEN COALESCE(active_slots, 0) ELSE 0 END), 0) AS active_slots,
        COALESCE(SUM(CASE WHEN status IN ('online','busy') AND COALESCE(draining, 0) = 0 THEN COALESCE(max_concurrent, 3) ELSE 0 END), 0) AS max_concurrent
      FROM agents
      WHERE COALESCE(host_type, 'docker') != 'ephemeral'
    `,
      )
      .get() as AgentOverviewRow;

    const executions = db
      .prepare(
        `
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END), 0) AS queued,
        COALESCE(SUM(CASE WHEN status IN ('running','paused') THEN 1 ELSE 0 END), 0) AS running,
        COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) AS passed,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
        COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) AS error,
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled
      FROM executions
    `,
      )
      .get() as ExecOverviewRow;

    const batches = db
      .prepare(
        `
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END), 0) AS queued,
        COALESCE(SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END), 0) AS running,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed
      FROM execution_batches
    `,
      )
      .get() as BatchOverviewRow;

    const artifactAgg = db
      .prepare(
        `
      SELECT COUNT(*) AS count, COALESCE(SUM(COALESCE(size_bytes, 0)), 0) AS total_size_bytes
      FROM exec_artifacts
    `,
      )
      .get() as ArtifactAggRow | undefined;

    const dbPath = process.env.GOSTATE_DB_PATH || path.join(__dirname, '..', '..', '..', 'data', 'gostate.db');
    let dbSizeBytes = 0;
    try {
      if (fs.existsSync(dbPath)) dbSizeBytes = fs.statSync(dbPath).size;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[admin] Falha ao ler tamanho do SQLite:', redactSecrets(msg));
    }

    const settings = getPlatformSettings(db);
    const qaSourcePath = resolveQaWorkspacePath(db);
    const lastSyncedAt =
      (db.prepare("SELECT value FROM settings WHERE key = 'qa_hub_last_synced_at'").get() as { value?: string } | undefined)
        ?.value || null;
    const qaCounts = db
      .prepare(
        `
      SELECT
        (SELECT COUNT(DISTINCT sprint) FROM qa_hub_specs) AS sprints,
        (SELECT COUNT(*) FROM qa_hub_specs) AS specs,
        (SELECT COUNT(*) FROM qa_hub_runs) AS runs,
        (SELECT COUNT(*) FROM qa_hub_evidences) AS evidences
    `,
      )
      .get() as QaCountsRow | undefined;

    const recentAudit = db
      .prepare(
        `
      SELECT al.*, u.name AS user_name, u.email AS user_email
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      ORDER BY al.created_at DESC
      LIMIT 10
    `,
      )
      .all();

    const ephAgg = db
      .prepare(
        `
      SELECT
        COUNT(*) AS total_ephemeral_runs,
        COALESCE(SUM(CASE WHEN status IN ('creating', 'running') THEN 1 ELSE 0 END), 0) AS active_ephemeral
      FROM ephemeral_containers
    `,
      )
      .get() as EphemeralAggRow | undefined;

    const ephemeralRuns = db
      .prepare(
        `
      SELECT id, name, execution_id, image_tag, status, started_at, ttl_expires_at, destroyed_at, destroy_reason
      FROM ephemeral_containers
      ORDER BY COALESCE(started_at, destroyed_at) DESC
      LIMIT 10
    `,
      )
      .all();

    return {
      users,
      agents,
      executions,
      batches,
      storage: {
        db_size_bytes: dbSizeBytes,
        artifacts_size_bytes: artifactAgg?.total_size_bytes ?? 0,
        artifacts_count: artifactAgg?.count ?? 0,
      },
      settings,
      qa_hub: {
        synced: (qaCounts?.specs ?? 0) > 0,
        source_detected: Boolean(qaSourcePath),
        source_configured: Boolean(qaSourcePath),
        source_path: summarizeSafePath(qaSourcePath),
        sprints: qaCounts?.sprints ?? 0,
        specs: qaCounts?.specs ?? 0,
        runs: qaCounts?.runs ?? 0,
        evidences: qaCounts?.evidences ?? 0,
        last_synced_at: lastSyncedAt,
      },
      recent_audit: recentAudit,
      ephAgg,
      ephemeral_runs: ephemeralRuns,
    };
  });

  const ping = await dockerClient.ping();
  let managedContainers = 0;
  if (ping.available) {
    try {
      const list = await dockerClient.listContainers(true);
      managedContainers = list.filter(isManagedDockerContainer).length;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[admin] Falha ao listar containers no overview:', redactSecrets(msg));
    }
  }

  res.json({
    users: dbAgg.users,
    agents: dbAgg.agents,
    executions: dbAgg.executions,
    batches: dbAgg.batches,
    storage: dbAgg.storage,
    settings: dbAgg.settings,
    qa_hub: dbAgg.qa_hub,
    recent_audit: dbAgg.recent_audit,
    ephemeral_runs: dbAgg.ephemeral_runs,
    runtime: {
      available: ping.available,
      socket_configured: Boolean(ping.socketPath),
      socket_path: summarizeSafePath(ping.socketPath),
      engine_version: ping.engineVersion || null,
      managed_containers: managedContainers,
      active_ephemeral: dbAgg.ephAgg?.active_ephemeral ?? 0,
      total_ephemeral_runs: dbAgg.ephAgg?.total_ephemeral_runs ?? 0,
    },
    cache: queryCache.stats(),
    rate_limits: getRateLimitTelemetry(),
    ai_config: getMaskedAiConfig(db),
  });
});

router.get('/settings', (_req: AuthRequest, res) => {
  const db = getDb();
  res.json({ settings: getPlatformSettings(db) });
});

router.put('/settings', (req: AuthRequest, res) => {
  const parse = UpdateSettingsSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const db = getDb();
  const settings = updatePlatformSettings(db, parse.data);
  queryCache.invalidate('admin:overview');

  try {
    const io = getIo();
    drainExecutionQueue(db, io);
    emitPulseUpdate(db, io);
  } catch {
    drainExecutionQueue(db, null);
  }

  logAudit({
    user_id: req.user!.id,
    action: 'update',
    entity: 'settings',
    detail: JSON.stringify(parse.data),
    ip: req.ip,
  });

  res.json({ settings });
});

router.get('/artifacts', (req: AuthRequest, res) => {
  const db = getDb();
  const { type, from, to } = req.query as Record<string, string | undefined>;
  const { limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 50, maxLimit: 200 });

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (type) {
    conditions.push('ea.type = ?');
    params.push(type);
  }
  if (from) {
    conditions.push('date(ea.created_at) >= date(?)');
    params.push(from);
  }
  if (to) {
    conditions.push('date(ea.created_at) <= date(?)');
    params.push(to);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const agg = db
    .prepare(
      `
    SELECT COUNT(*) AS total, COALESCE(SUM(COALESCE(ea.size_bytes, 0)), 0) AS total_size_bytes
    FROM exec_artifacts ea
    ${where}
  `,
    )
    .get(...params) as ArtifactAggRow | undefined;

  const artifacts = db
    .prepare(
      `
    SELECT ea.*, e.status AS execution_status, tc.title AS tc_title
    FROM exec_artifacts ea
    LEFT JOIN executions e ON e.id = ea.execution_id
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    ${where}
    ORDER BY ea.created_at DESC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, limit, offset);

  res.json({
    artifacts,
    total: agg?.total ?? 0,
    total_size_bytes: agg?.total_size_bytes ?? 0,
    limit,
    offset,
  });
});

router.delete('/artifacts', (req: AuthRequest, res) => {
  const db = getDb();
  try {
    const { from, to } = req.body as { from?: string; to?: string };

    let query = 'SELECT id, path FROM exec_artifacts WHERE 1=1';
    const params: unknown[] = [];
    if (from) {
      query += ' AND date(created_at) >= date(?)';
      params.push(from);
    }
    if (to) {
      query += ' AND date(created_at) <= date(?)';
      params.push(to);
    }

    const rows = db.prepare(query).all(...params) as Array<{ id: string; path: string }>;

    let deleted_files = 0;
    for (const row of rows) {
      if (row.path) {
        const abs = path.isAbsolute(row.path) ? row.path : path.join(__dirname, '..', '..', '..', 'data', row.path);
        try {
          fs.unlinkSync(abs);
          deleted_files++;
        } catch {
          // Artifact file may already have been pruned from disk
        }
      }
    }

    let delQuery = 'DELETE FROM exec_artifacts WHERE 1=1';
    const delParams: unknown[] = [];
    if (from) {
      delQuery += ' AND date(created_at) >= date(?)';
      delParams.push(from);
    }
    if (to) {
      delQuery += ' AND date(created_at) <= date(?)';
      delParams.push(to);
    }
    const result = db.prepare(delQuery).run(...delParams);

    logAudit({
      user_id: req.user!.id,
      action: 'cleanup',
      entity: 'artifacts',
      detail: `deleted_records=${result.changes}, deleted_files=${deleted_files}`,
      ip: req.ip,
    });

    res.json({ deleted_records: result.changes, deleted_files });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno';
    console.error('[admin] Erro ao limpar artefatos:', redactSecrets(msg));
    res.status(500).json({ error: 'Erro interno ao limpar artefatos' });
  }
});

export default router;
