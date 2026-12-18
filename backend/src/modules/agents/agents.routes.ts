import { Router, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import { getDb } from '../../db/schema';
import { authenticate, requireRole, AuthRequest } from '../../shared/middleware/auth';
import { getIo } from '../../realtime/gateway';
import { parseJSON } from '../../shared/utils';
import { getEnvConfig } from '../../platform/env-config';
import { drainExecutionQueue, recomputeAgentCapacity } from '../execution-engine/queue-dispatcher';
import { logAudit } from '../../shared/audit';

interface AgentRow {
  id: string;
  name: string;
  status: string;
  host_type: string | null;
  max_concurrent: number | null;
  active_slots: number | null;
  draining: number | null;
  capabilities: string | null;
  system_metrics: string | null;
  deploy_config?: string | null;
  token_prefix?: string | null;
  last_heartbeat: string | null;
  created_at: string;
}

const router = Router();
router.use(authenticate);

const CreateAgentSchema = z.object({
  name: z.string().min(1).max(100),
  host_type: z.enum(['kiri', 'docker', 'vps', 'node']).default('docker'),
  max_concurrent: z.number().int().min(1).max(20).optional(),
  capabilities: z
    .object({
      browsers: z.array(z.string()).default(['chromium']),
      frameworks: z.array(z.string()).default(['playwright']),
      os: z.string().optional(),
      max_concurrent: z.number().int().min(1).max(20).default(3),
    })
    .default({}),
});

const ProvisionAgentSchema = z.object({
  name: z.string().min(1).max(100),
  host_type: z.enum(['kiri', 'docker', 'vps', 'node']).default('docker'),
  max_concurrent: z.number().int().min(1).max(20).default(3),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).default(['chromium']),
  backend_url: z.string().max(400).optional(),
});

const PatchAgentSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  max_concurrent: z.number().int().min(1).max(20).optional(),
  draining: z.boolean().optional(),
  host_type: z.enum(['kiri', 'docker', 'vps', 'node']).optional(),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).optional(),
});

function formatAgentRow(a: AgentRow, includeDeployConfig = false) {
  const caps = parseJSON<Record<string, unknown>>(a.capabilities, {});
  const row: Record<string, unknown> = {
    id: a.id,
    name: a.name,
    status: a.status,
    host_type: a.host_type || 'docker',
    max_concurrent: Math.max(1, Number(a.max_concurrent || caps.max_concurrent || 3)),
    active_slots: Number(a.active_slots || 0),
    draining: Boolean(a.draining),
    capabilities: caps,
    system_metrics: parseJSON<Record<string, unknown>>(a.system_metrics || '{}', {}),
    last_heartbeat: a.last_heartbeat,
    created_at: a.created_at,
  };
  if (includeDeployConfig) {
    row.deploy_config = parseJSON<Record<string, unknown>>(a.deploy_config || '{}', {});
  }
  return row;
}

function buildProvisionCommands(params: {
  agentName: string;
  token: string;
  backendUrl: string;
  maxConcurrent: number;
  browsers: string[];
}) {
  const slug = params.agentName.toLowerCase().replace(/[^a-z0-9]/g, '-') || 'runner';
  const dockerBackendUrl = params.backendUrl
    .replace('localhost', 'host.docker.internal')
    .replace('127.0.0.1', 'host.docker.internal');
  const browsersCsv = params.browsers.join(',');

  const kiri_powershell = `$env:AGENT_TOKEN="${params.token}"
$env:BACKEND_URL="${params.backendUrl}"
$env:AGENT_MAX_CONCURRENT="${params.maxConcurrent}"
$env:AGENT_BROWSERS="${browsersCsv}"
$env:AGENT_HOST_TYPE="kiri"
npm.cmd run dev --prefix agent`;

  const docker_bash = `docker run -d \\
  --name gostate-agent-${slug} \\
  --restart unless-stopped \\
  --add-host=host.docker.internal:host-gateway \\
  -e AGENT_TOKEN="${params.token}" \\
  -e BACKEND_URL="${dockerBackendUrl}" \\
  -e AGENT_MAX_CONCURRENT="${params.maxConcurrent}" \\
  -e AGENT_BROWSERS="${browsersCsv}" \\
  -e AGENT_HOST_TYPE="docker" \\
  gostate-agent:latest`;

  const docker_powershell = `docker run -d \`
  --name gostate-agent-${slug} \`
  --restart unless-stopped \`
  --add-host=host.docker.internal:host-gateway \`
  -e "AGENT_TOKEN=${params.token}" \`
  -e "BACKEND_URL=${dockerBackendUrl}" \`
  -e "AGENT_MAX_CONCURRENT=${params.maxConcurrent}" \`
  -e "AGENT_BROWSERS=${browsersCsv}" \`
  -e "AGENT_HOST_TYPE=docker" \`
  gostate-agent:latest`;

  const docker_compose = `services:
  agent-${slug}:
    build: ./agent
    restart: unless-stopped
    environment:
      AGENT_TOKEN: "${params.token}"
      BACKEND_URL: "${dockerBackendUrl}"
      AGENT_MAX_CONCURRENT: ${params.maxConcurrent}
      AGENT_BROWSERS: "${browsersCsv}"
      AGENT_HOST_TYPE: "docker"
    extra_hosts:
      - "host.docker.internal:host-gateway"`;

  const vps_bash = `cat << 'EOF' > .env.agent
AGENT_TOKEN=${params.token}
BACKEND_URL=${params.backendUrl}
AGENT_MAX_CONCURRENT=${params.maxConcurrent}
AGENT_BROWSERS=${browsersCsv}
AGENT_HOST_TYPE=vps
NODE_ENV=production
EOF
docker run -d --name gostate-agent-${slug} --restart unless-stopped --env-file .env.agent gostate-agent:latest`;

  const vps_systemd = `[Unit]
Description=goState QA Agent (${params.agentName})
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/gostate/agent
Environment=AGENT_TOKEN=${params.token}
Environment=BACKEND_URL=${params.backendUrl}
Environment=AGENT_MAX_CONCURRENT=${params.maxConcurrent}
Environment=AGENT_BROWSERS=${browsersCsv}
Environment=AGENT_HOST_TYPE=vps
Environment=NODE_ENV=production
ExecStart=/usr/bin/node dist/agent.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target`;

  const node_bash = `AGENT_TOKEN="${params.token}" BACKEND_URL="${params.backendUrl}" AGENT_MAX_CONCURRENT=${params.maxConcurrent} AGENT_BROWSERS="${browsersCsv}" AGENT_HOST_TYPE=node npm start --prefix agent`;
  const node_powershell = `$env:AGENT_TOKEN="${params.token}"; $env:BACKEND_URL="${params.backendUrl}"; $env:AGENT_MAX_CONCURRENT="${params.maxConcurrent}"; $env:AGENT_BROWSERS="${browsersCsv}"; $env:AGENT_HOST_TYPE="node"; npm.cmd start --prefix agent`;

  return {
    kiri_powershell,
    docker_bash,
    docker_powershell,
    docker_compose,
    vps_bash,
    vps_systemd,
    node_bash,
    node_powershell,
  };
}

router.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const isAdmin = req.user!.role === 'admin';
  const agents = db
    .prepare(
      `
    SELECT id, name, status, host_type, max_concurrent, active_slots, draining,
      capabilities, system_metrics${isAdmin ? ', deploy_config' : ''}, last_heartbeat, created_at
    FROM agents
    ORDER BY created_at DESC
  `,
    )
    .all() as AgentRow[];
  res.json({ agents: agents.map((a) => formatAgentRow(a, isAdmin)) });
});

router.post('/provision', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const parse = ProvisionAgentSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const { name, host_type, max_concurrent, browsers, backend_url } = parse.data;
  const id = uuidv4();
  const token = `${uuidv4()}-${uuidv4()}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const tokenPrefix = token.slice(0, 8);
  const resolvedBackendUrl = (backend_url || getEnvConfig().backendUrl).replace(/\/+$/, '');
  const capabilities = {
    browsers,
    frameworks: ['playwright'],
    max_concurrent,
  };
  const deployConfig = {
    backend_url: resolvedBackendUrl,
    max_concurrent: String(max_concurrent),
    host_type,
  };

  const db = getDb();
  db.prepare(
    `
    INSERT INTO agents (
      id, name, token, token_hash, token_prefix, status, host_type,
      max_concurrent, active_slots, draining, capabilities, deploy_config
    ) VALUES (?, ?, ?, ?, ?, 'offline', ?, ?, 0, 0, ?, ?)
  `,
  ).run(
    id,
    name.trim(),
    `sha256:${tokenHash}`,
    tokenHash,
    tokenPrefix,
    host_type,
    max_concurrent,
    JSON.stringify(capabilities),
    JSON.stringify(deployConfig),
  );

  const created = db.prepare('SELECT * FROM agents WHERE id = ?').get(id) as AgentRow;
  const commands = buildProvisionCommands({
    agentName: name.trim(),
    token,
    backendUrl: resolvedBackendUrl,
    maxConcurrent: max_concurrent,
    browsers,
  });

  logAudit({
    user_id: req.user!.id,
    action: 'provision',
    entity: 'agent',
    entity_id: id,
    detail: `${name.trim()} (${host_type}, ${max_concurrent}x)`,
    ip: req.ip,
  });

  res.status(201).json({
    agent: { ...formatAgentRow(created, true), token_prefix: tokenPrefix },
    token,
    commands,
  });
});

router.post('/', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const parse = CreateAgentSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const { name, capabilities, host_type } = parse.data;
  const maxConcurrent = parse.data.max_concurrent ?? capabilities.max_concurrent ?? 3;
  const mergedCaps = { ...capabilities, max_concurrent: maxConcurrent };

  const id = uuidv4();
  const token = `${uuidv4()}-${uuidv4()}`;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const tokenPrefix = token.slice(0, 8);
  const db = getDb();
  db.prepare(
    `
    INSERT INTO agents (id, name, token, token_hash, token_prefix, host_type, max_concurrent, capabilities)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(id, name, `sha256:${tokenHash}`, tokenHash, tokenPrefix, host_type, maxConcurrent, JSON.stringify(mergedCaps));

  res.status(201).json({
    agent: {
      id,
      name,
      token,
      token_prefix: tokenPrefix,
      host_type,
      max_concurrent: maxConcurrent,
      active_slots: 0,
      draining: false,
      capabilities: mergedCaps,
      status: 'offline',
    },
  });
});

router.get('/:id', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const isAdmin = req.user!.role === 'admin';
  const agent = db
    .prepare(
      `
    SELECT id, name, status, host_type, max_concurrent, active_slots, draining,
      capabilities, system_metrics${isAdmin ? ', deploy_config' : ''}, last_heartbeat, created_at
    FROM agents WHERE id = ?
  `,
    )
    .get(req.params.id) as AgentRow | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }
  res.json({ agent: formatAgentRow(agent, isAdmin) });
});

router.patch('/:id', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const parse = PatchAgentSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const db = getDb();
  const agent = db.prepare('SELECT * FROM agents WHERE id = ?').get(req.params.id) as AgentRow | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }

  const caps = parseJSON<Record<string, unknown>>(agent.capabilities, {});
  const nextMaxConcurrent = parse.data.max_concurrent ?? agent.max_concurrent ?? 3;
  if (parse.data.max_concurrent !== undefined) {
    caps.max_concurrent = parse.data.max_concurrent;
  }
  if (parse.data.browsers !== undefined) {
    caps.browsers = parse.data.browsers;
  }

  db.prepare(
    `
    UPDATE agents
    SET
      name = COALESCE(?, name),
      max_concurrent = ?,
      draining = COALESCE(?, draining),
      host_type = COALESCE(?, host_type),
      capabilities = ?
    WHERE id = ?
  `,
  ).run(
    parse.data.name?.trim() ?? null,
    nextMaxConcurrent,
    parse.data.draining !== undefined ? (parse.data.draining ? 1 : 0) : null,
    parse.data.host_type ?? null,
    JSON.stringify(caps),
    req.params.id,
  );

  let io: ReturnType<typeof getIo> | null = null;
  try {
    io = getIo();
  } catch {
    io = null;
  }

  if (parse.data.max_concurrent !== undefined || parse.data.draining !== undefined || parse.data.host_type !== undefined) {
    io?.to(`agent:${req.params.id}`).emit('agent:config_update', {
      agentId: req.params.id,
      max_concurrent: nextMaxConcurrent,
      draining: parse.data.draining ?? Boolean(agent.draining),
      host_type: parse.data.host_type ?? agent.host_type ?? 'docker',
    });
  }

  recomputeAgentCapacity(db, io, req.params.id);
  drainExecutionQueue(db, io);

  const updated = db
    .prepare(
      `
    SELECT id, name, status, host_type, max_concurrent, active_slots, draining,
      capabilities, system_metrics, deploy_config, last_heartbeat, created_at
    FROM agents WHERE id = ?
  `,
    )
    .get(req.params.id) as AgentRow;

  logAudit({
    user_id: req.user!.id,
    action: 'update',
    entity: 'agent',
    entity_id: req.params.id,
    detail: JSON.stringify(parse.data),
    ip: req.ip,
  });

  res.json({ agent: formatAgentRow(updated, true) });
});

router.get('/:id/token', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const agent = db.prepare('SELECT id, name, token_prefix FROM agents WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; token_prefix: string | null }
    | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }
  res.json({
    token_prefix: agent.token_prefix,
    message: 'O token completo só é exibido na criação. Se perdido, regenere com POST /:id/regenerate-token.',
  });
});

router.post('/:id/regenerate-token', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const agent = db.prepare('SELECT id, name FROM agents WHERE id = ?').get(req.params.id) as
    | { id: string; name: string }
    | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }
  const newToken = `${uuidv4()}-${uuidv4()}`;
  const newTokenHash = crypto.createHash('sha256').update(newToken).digest('hex');
  const newTokenPrefix = newToken.slice(0, 8);
  db.prepare('UPDATE agents SET token_hash = ?, token_prefix = ?, token = ? WHERE id = ?').run(
    newTokenHash,
    newTokenPrefix,
    `sha256:${newTokenHash}`,
    req.params.id,
  );
  res.json({
    agent_id: agent.id,
    agent_name: agent.name,
    token: newToken,
    token_prefix: newTokenPrefix,
    warning: 'Salve este token agora — ele não poderá ser recuperado depois.',
  });
});

router.put('/:id', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const { name, capabilities } = req.body as { name?: unknown; capabilities?: Record<string, unknown> };
  const db = getDb();
  const agent = db.prepare('SELECT id, capabilities FROM agents WHERE id = ?').get(req.params.id) as
    | { id: string; capabilities: string | null }
    | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }

  if (name !== undefined) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Nome inválido' });
      return;
    }
    db.prepare('UPDATE agents SET name = ? WHERE id = ?').run(name.trim(), req.params.id);
  }

  if (capabilities !== undefined) {
    const current = parseJSON<Record<string, unknown>>(agent.capabilities, {});
    const merged = { ...current, ...capabilities };
    db.prepare('UPDATE agents SET capabilities = ? WHERE id = ?').run(JSON.stringify(merged), req.params.id);
    if (typeof capabilities.max_concurrent === 'number') {
      db.prepare('UPDATE agents SET max_concurrent = ? WHERE id = ?').run(capabilities.max_concurrent, req.params.id);
    }
  }

  const updated = db
    .prepare(
      `
    SELECT id, name, status, host_type, max_concurrent, active_slots, draining,
      capabilities, system_metrics, deploy_config, last_heartbeat, created_at
    FROM agents WHERE id = ?
  `,
    )
    .get(req.params.id) as AgentRow;
  res.json({ agent: formatAgentRow(updated, true) });
});

router.put('/:id/deploy-config', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const agent = db.prepare('SELECT id, name, deploy_config FROM agents WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; deploy_config: string | null }
    | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }

  const allowed = ['backend_url', 'docker_image', 'node_env', 'extra_env', 'notes', 'max_concurrent'];
  const config: Record<string, string> = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) config[key] = String(req.body[key]);
  }
  const current = parseJSON<Record<string, unknown>>(agent.deploy_config || '{}', {});
  const merged = { ...current, ...config };
  db.prepare('UPDATE agents SET deploy_config = ? WHERE id = ?').run(JSON.stringify(merged), req.params.id);
  res.json({ deploy_config: merged });
});

router.get('/:id/install-command', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const agent = db
    .prepare('SELECT id, name, token_prefix, max_concurrent, capabilities, deploy_config FROM agents WHERE id = ?')
    .get(req.params.id) as AgentRow | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }

  const cfg = parseJSON<{ backend_url?: string; max_concurrent?: string | number; node_env?: string }>(
    agent.deploy_config || '{}',
    {},
  );
  const caps = parseJSON<{ browsers?: string[] }>(agent.capabilities || '{}', {});
  const backendUrl = cfg.backend_url || getEnvConfig().backendUrl;
  const maxConcurrent = Number(cfg.max_concurrent || agent.max_concurrent || 3);
  const browsers = Array.isArray(caps.browsers) ? caps.browsers : ['chromium'];

  const commands = buildProvisionCommands({
    agentName: agent.name,
    token: 'SEU_AGENT_TOKEN',
    backendUrl,
    maxConcurrent,
    browsers,
  });

  res.json({
    agent_id: agent.id,
    agent_name: agent.name,
    token_prefix: agent.token_prefix,
    token_warning: 'O token completo não é armazenado. Use o token salvo na criação ou regenere com POST /:id/regenerate-token.',
    backend_url: backendUrl,
    commands,
    env_vars: {
      AGENT_TOKEN: 'SEU_AGENT_TOKEN (salvo na criação)',
      BACKEND_URL: backendUrl,
      NODE_ENV: cfg.node_env || 'production',
    },
  });
});

router.post('/:id/check-status', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const agent = db
    .prepare('SELECT id, name, status, last_heartbeat FROM agents WHERE id = ?')
    .get(req.params.id) as { id: string; name: string; status: string; last_heartbeat: string | null } | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }

  if (agent.status !== 'offline' && agent.last_heartbeat) {
    const lastHb = new Date(agent.last_heartbeat).getTime();
    const diffSeconds = (Date.now() - lastHb) / 1000;
    if (diffSeconds > 45) {
      db.prepare("UPDATE agents SET status = 'offline', active_slots = 0 WHERE id = ?").run(agent.id);
      db.prepare("UPDATE executions SET status = 'error' WHERE agent_id = ? AND status IN ('running','queued')").run(
        agent.id,
      );
      try {
        getIo().emit('agent:offline', { agentId: agent.id, agentName: agent.name });
      } catch {
        // Socket.IO is optional during standalone unit tests
      }
      res.json({
        status: 'offline',
        changed: true,
        message: `Agente marcado offline (sem heartbeat há ${Math.round(diffSeconds)}s)`,
      });
      return;
    }
  }

  const updated = db
    .prepare('SELECT id, name, status, last_heartbeat FROM agents WHERE id = ?')
    .get(req.params.id) as { status: string };
  res.json({ status: updated.status, changed: false });
});

router.delete('/:id', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const agent = db.prepare('SELECT id FROM agents WHERE id = ?').get(req.params.id) as { id: string } | undefined;
  if (!agent) {
    res.status(404).json({ error: 'Agente não encontrado' });
    return;
  }
  db.prepare('UPDATE executions SET agent_id = NULL WHERE agent_id = ?').run(req.params.id);
  db.prepare('UPDATE schedules SET agent_id = NULL WHERE agent_id = ?').run(req.params.id);
  db.prepare('DELETE FROM agents WHERE id = ?').run(req.params.id);
  res.json({ message: 'Agente removido com sucesso' });
});

export default router;
