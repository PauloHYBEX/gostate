import Database from 'better-sqlite3';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { Server as SocketServer } from 'socket.io';
import { DockerEngineClient, dockerClient } from './docker-engine.client';
import { getEnvConfig } from '../../platform/env-config';
import { parseJSON } from '../../shared/utils';

export type SocketEmitter = Pick<SocketServer, 'emit' | 'to'> | null | undefined;

export interface EphemeralSpawnConfig {
  template_id?: string;
  base_image?: string;
  memory_mb?: number;
  nano_cpus?: number;
  ttl_seconds?: number;
}

export function emitEphemeralRecord(io: SocketEmitter, record: any) {
  if (!io || !record) return;
  io.emit('ephemeral:update', {
    id: record.id,
    container_docker_id: record.container_docker_id,
    name: record.name,
    execution_id: record.execution_id,
    image_tag: record.image_tag,
    status: record.status,
    started_at: record.started_at,
    ttl_expires_at: record.ttl_expires_at,
    destroyed_at: record.destroyed_at,
    destroy_reason: record.destroy_reason,
  });
}

export async function spawnEphemeralExecution(
  db: Database.Database,
  io: SocketEmitter,
  execId: string,
  config: EphemeralSpawnConfig = {},
  client: DockerEngineClient = dockerClient,
) {
  const execRow = db.prepare('SELECT id, browsers, source_meta FROM executions WHERE id = ?').get(execId) as any;
  if (!execRow) throw new Error('Execução não encontrada para container efêmero');

  const tpl = config.template_id
    ? (db.prepare('SELECT * FROM ephemeral_templates WHERE id = ?').get(config.template_id) as any)
    : (db.prepare('SELECT * FROM ephemeral_templates ORDER BY created_at ASC LIMIT 1').get() as any);

  const imageTag = config.base_image || tpl?.base_image || 'gostate-agent:local';
  const memoryMb = Math.min(8192, Math.max(256, Number(config.memory_mb || tpl?.memory_mb || 1024)));
  const nanoCpus = Math.min(4_000_000_000, Math.max(250_000_000, Number(config.nano_cpus || tpl?.nano_cpus || 1_000_000_000)));
  const ttlSeconds = Math.min(3600, Math.max(30, Number(config.ttl_seconds || tpl?.ttl_seconds || 300)));

  const ephId = uuidv4();
  const shortId = execId.slice(0, 8);
  const containerName = `gostate-eph-${shortId}-${ephId.slice(0, 4)}`;
  const nowIso = new Date().toISOString();
  const ttlExpiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  // Create dedicated ephemeral agent credentials so the isolated container authenticates cleanly
  const ephAgentId = uuidv4();
  const rawToken = `eph-${uuidv4()}-${crypto.randomBytes(12).toString('hex')}`;
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const browsers = parseJSON<string[]>(execRow.browsers, ['chromium']);

  db.transaction(() => {
    db.prepare(`
      INSERT INTO agents (
        id, name, token, token_hash, token_prefix, status, host_type,
        max_concurrent, active_slots, draining, capabilities, system_metrics
      ) VALUES (?, ?, ?, ?, ?, 'offline', 'ephemeral', 1, 0, 1, ?, ?)
    `).run(
      ephAgentId,
      containerName,
      'sha256:' + tokenHash,
      tokenHash,
      rawToken.slice(0, 8),
      JSON.stringify({ browsers, frameworks: ['playwright'], max_concurrent: 1, ephemeral: true, targetExecId: execId }),
      JSON.stringify({ ephemeral: true, targetExecId: execId }),
    );

    db.prepare(`
      INSERT INTO ephemeral_containers (
        id, name, template_id, execution_id, image_tag, status, host_info_json, started_at, ttl_expires_at
      ) VALUES (?, ?, ?, ?, ?, 'creating', ?, ?, ?)
    `).run(
      ephId,
      containerName,
      tpl?.id || null,
      execId,
      imageTag,
      JSON.stringify({ agentId: ephAgentId, memoryMb, nanoCpus, ttlSeconds }),
      nowIso,
      ttlExpiresAt,
    );

    const prevMeta = parseJSON<Record<string, unknown>>(execRow.source_meta, {});
    const nextMeta = { ...prevMeta, ephemeral_name: containerName };
    db.prepare(`
      UPDATE executions
      SET execution_mode = 'ephemeral', ephemeral_container_id = ?, agent_id = ?, source_meta = ?
      WHERE id = ?
    `).run(ephId, ephAgentId, JSON.stringify(nextMeta), execId);
  })();

  const initialRecord = db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(ephId);
  emitEphemeralRecord(io, initialRecord);

  const ping = await client.ping();
  if (!ping.available) {
    db.prepare(`
      UPDATE ephemeral_containers
      SET status = 'failed', destroyed_at = ?, destroy_reason = ?
      WHERE id = ?
    `).run(new Date().toISOString(), `runtime_unavailable: ${ping.error || 'no docker socket'}`, ephId);
    db.prepare(`
      UPDATE executions
      SET status = 'error', finished_at = datetime('now'),
          logs = COALESCE(logs, '') || ?
      WHERE id = ?
    `).run(`\n[Ephemeral] Runtime Docker/Kiri indisponível (${ping.error || 'sem socket'})`, execId);
    db.prepare('DELETE FROM agents WHERE id = ?').run(ephAgentId);
    emitEphemeralRecord(io, db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(ephId));
    io?.emit('exec:finished', { id: execId, status: 'error' });
    return { ok: false as const, error: ping.error || 'Runtime indisponível', ephemeral: db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(ephId) };
  }

  try {
    const network = await client.detectCurrentBackendNetwork();
    const envCfg = getEnvConfig();
    const backendUrl = envCfg.backendUrl.includes('localhost') && network
      ? 'http://backend:4000'
      : envCfg.backendUrl;

    const tplEnv = parseJSON<Record<string, string>>(tpl?.env_json, {});
    const envList = [
      ...Object.entries(tplEnv).map(([k, v]) => `${k}=${v}`),
      `AGENT_TOKEN=${rawToken}`,
      `BACKEND_URL=${backendUrl}`,
      'AGENT_MAX_CONCURRENT=1',
      'AGENT_HOST_TYPE=ephemeral',
      'AGENT_EPHEMERAL_ONCE=true',
      `AGENT_TARGET_EXEC_ID=${execId}`,
    ];

    const created = await client.createContainer(containerName, {
      Image: imageTag,
      Env: envList,
      Labels: {
        'gostate.managed': 'true',
        'gostate.ephemeral': 'true',
        'gostate.exec_id': execId,
        'gostate.eph_id': ephId,
      },
      HostConfig: {
        SecurityOpt: ['no-new-privileges:true'],
        PidsLimit: 256,
        Memory: memoryMb * 1024 * 1024,
        NanoCpus: nanoCpus,
        ...(network ? { NetworkMode: network } : {}),
      },
    });

    await client.startContainer(created.Id);

    db.prepare(`
      UPDATE ephemeral_containers
      SET container_docker_id = ?, status = 'running', host_info_json = ?
      WHERE id = ?
    `).run(created.Id, JSON.stringify({ agentId: ephAgentId, network, memoryMb, nanoCpus, ttlSeconds }), ephId);

    const runningRecord = db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(ephId);
    emitEphemeralRecord(io, runningRecord);
    io?.emit('container:update', {
      action: 'spawned',
      containerId: ephId,
      dockerId: created.Id,
      executionId: execId,
      status: 'running',
      imageTag,
    });

    return { ok: true as const, ephemeral: runningRecord };
  } catch (err: any) {
    const reason = err?.message || 'Erro ao iniciar container efêmero';
    db.prepare(`
      UPDATE ephemeral_containers
      SET status = 'failed', destroyed_at = ?, destroy_reason = ?
      WHERE id = ?
    `).run(new Date().toISOString(), reason, ephId);
    db.prepare(`
      UPDATE executions
      SET status = 'error', finished_at = datetime('now'), logs = COALESCE(logs, '') || ?
      WHERE id = ?
    `).run(`\n[Ephemeral] Falha ao iniciar container: ${reason}`, execId);
    db.prepare('DELETE FROM agents WHERE id = ?').run(ephAgentId);
    emitEphemeralRecord(io, db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(ephId));
    io?.emit('exec:finished', { id: execId, status: 'error' });
    return { ok: false as const, error: reason, ephemeral: db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(ephId) };
  }
}

const pendingVideoFlushes = new Map<string, () => void>();
const scheduledDestroys = new Set<string>();

export function notifyVideoUploadedForExecution(execId: string): void {
  const resolver = pendingVideoFlushes.get(execId);
  if (resolver) {
    pendingVideoFlushes.delete(execId);
    resolver();
  }
}

export async function scheduleEphemeralDestroyWithVideoFlush(
  db: Database.Database,
  io: SocketEmitter,
  execId: string,
  reason = 'completed',
  waitMs = 3500,
  client: DockerEngineClient = dockerClient,
) {
  if (scheduledDestroys.has(execId)) return null;
  scheduledDestroys.add(execId);
  try {
    const exec = db.prepare('SELECT video_enabled FROM executions WHERE id = ?').get(execId) as { video_enabled?: number } | undefined;
    const hasVideo = (db.prepare("SELECT COUNT(*) AS n FROM exec_artifacts WHERE execution_id = ? AND type = 'video'").get(execId) as any)?.n > 0;
    if (exec?.video_enabled && !hasVideo && waitMs > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          pendingVideoFlushes.delete(execId);
          resolve();
        }, waitMs);
        pendingVideoFlushes.set(execId, () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    return await destroyEphemeralForExecution(db, io, execId, reason, client);
  } finally {
    scheduledDestroys.delete(execId);
  }
}

export async function destroyEphemeralForExecution(
  db: Database.Database,
  io: SocketEmitter,
  execId: string,
  reason = 'completed',
  client: DockerEngineClient = dockerClient,
) {
  const row = db.prepare(`
    SELECT * FROM ephemeral_containers
    WHERE execution_id = ? AND status NOT IN ('destroyed')
    ORDER BY started_at DESC LIMIT 1
  `).get(execId) as any;

  if (!row) return null;

  if (row.container_docker_id) {
    try {
      await client.removeContainer(row.container_docker_id, true, true);
    } catch {}
  }

  const hostInfo = parseJSON<{ agentId?: string }>(row.host_info_json, {});
  if (hostInfo.agentId) {
    try {
      db.prepare('UPDATE executions SET agent_id = NULL WHERE agent_id = ?').run(hostInfo.agentId);
      db.prepare('DELETE FROM agents WHERE id = ?').run(hostInfo.agentId);
    } catch {}
  }

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE ephemeral_containers
    SET status = 'destroyed', destroyed_at = ?, destroy_reason = ?
    WHERE id = ?
  `).run(nowIso, reason, row.id);

  const updated = db.prepare('SELECT * FROM ephemeral_containers WHERE id = ?').get(row.id);
  emitEphemeralRecord(io, updated);
  io?.emit('container:update', {
    action: 'destroyed',
    containerId: row.id,
    dockerId: row.container_docker_id,
    executionId: execId,
    status: 'destroyed',
    destroyReason: reason,
  });
  return updated;
}

export async function reapExpiredEphemeralContainers(
  db: Database.Database,
  io: SocketEmitter,
  client: DockerEngineClient = dockerClient,
): Promise<number> {
  const candidates = db.prepare(`
    SELECT ec.id, ec.execution_id, ec.container_docker_id, ec.host_info_json, ec.ttl_expires_at,
      e.status AS exec_status
    FROM ephemeral_containers ec
    LEFT JOIN executions e ON e.id = ec.execution_id
    WHERE ec.status IN ('creating', 'running')
      AND (
        (ec.ttl_expires_at IS NOT NULL AND datetime(ec.ttl_expires_at) <= datetime('now'))
        OR e.status IN ('passed', 'failed', 'error', 'cancelled')
      )
  `).all() as any[];

  let reaped = 0;
  for (const row of candidates) {
    const isTerminal = ['passed', 'failed', 'error', 'cancelled'].includes(row.exec_status || '');
    const reason = isTerminal ? `exec_${row.exec_status}` : 'ttl_expired';
    if (!isTerminal && row.execution_id) {
      db.prepare(`
        UPDATE executions
        SET status = 'error', finished_at = datetime('now'),
            logs = COALESCE(logs, '') || '\n[Ephemeral] TTL expirado — container encerrado pelo servidor.'
        WHERE id = ? AND status IN ('queued', 'running', 'paused')
      `).run(row.execution_id);
      io?.emit('exec:finished', { id: row.execution_id, status: 'error' });
    }
    if (row.execution_id) {
      await destroyEphemeralForExecution(db, io, row.execution_id, reason, client);
    } else {
      if (row.container_docker_id) {
        try { await client.removeContainer(row.container_docker_id, true, true); } catch {}
      }
      db.prepare("UPDATE ephemeral_containers SET status = 'destroyed', destroyed_at = ?, destroy_reason = ? WHERE id = ?")
        .run(new Date().toISOString(), reason, row.id);
    }
    reaped += 1;
  }
  return reaped;
}

let reaperTimer: NodeJS.Timeout | null = null;
export function startEphemeralReaper(
  getDbFn: () => Database.Database,
  getIoFn: () => SocketEmitter,
  intervalMs = 30000,
) {
  if (reaperTimer) return;
  reaperTimer = setInterval(() => {
    try {
      const db = getDbFn();
      let io: SocketEmitter = null;
      try { io = getIoFn(); } catch {}
      void reapExpiredEphemeralContainers(db, io);
    } catch {}
  }, intervalMs);
}
