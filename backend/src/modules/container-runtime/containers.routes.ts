import { Router, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { authenticate, requireRole, AuthRequest } from '../../shared/middleware/auth';
import { getIo } from '../../realtime/gateway';
import { dockerClient } from './docker-engine.client';
import { parseJSON } from '../../shared/utils';
import { getEnvConfig } from '../../platform/env-config';
import { logAudit } from '../../shared/audit';

const router = Router();
router.use(authenticate);

export const ALLOWLISTED_BASE_IMAGES = [
  'gostate-agent:local',
  'node:20-slim',
  'node:22-slim',
  'nginx:alpine',
] as const;

const IMAGE_TAG_REGEX = /^[a-z0-9][a-z0-9._:-]{0,80}$/i;
const CONTAINER_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,60}$/;
const NPM_PKG_REGEX = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9._-]+)?$/i;
const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]{0,63}$/;

export function isManagedDockerContainer(container: { Names?: string[]; Labels?: Record<string, string> }): boolean {
  if (container.Labels?.['gostate.managed'] === 'true') return true;
  const names = Array.isArray(container.Names) ? container.Names : [];
  return names.some((n) => n.replace(/^\//, '').startsWith('gostate-'));
}

export function validateCustomImageInput(input: {
  base_image: string;
  tag: string;
  npm_packages?: string[];
  env?: Record<string, string>;
  labels?: Record<string, string>;
}) {
  if (!(ALLOWLISTED_BASE_IMAGES as readonly string[]).includes(input.base_image)) {
    return { valid: false as const, error: `Base image não permitida. Permitidas: ${ALLOWLISTED_BASE_IMAGES.join(', ')}` };
  }
  if (!IMAGE_TAG_REGEX.test(input.tag)) {
    return { valid: false as const, error: 'Tag de imagem inválida' };
  }
  for (const pkg of input.npm_packages || []) {
    if (!NPM_PKG_REGEX.test(pkg)) {
      return { valid: false as const, error: `Pacote npm inválido: ${pkg}` };
    }
  }
  for (const [k, v] of Object.entries(input.env || {})) {
    if (!ENV_KEY_REGEX.test(k) || /[\r\n\0]/.test(String(v))) {
      return { valid: false as const, error: `Variável de ambiente inválida: ${k}` };
    }
  }
  for (const [k, v] of Object.entries(input.labels || {})) {
    if (!/^[a-z0-9._-]+$/i.test(k) || /[\r\n\0]/.test(String(v))) {
      return { valid: false as const, error: `Label inválida: ${k}` };
    }
  }
  return { valid: true as const };
}

export function buildSafeDockerfile(params: {
  base_image: string;
  npm_packages?: string[];
  env?: Record<string, string>;
}): string {
  const lines = [`FROM ${params.base_image}`];
  for (const [k, v] of Object.entries(params.env || {})) {
    lines.push(`ENV ${k}=${JSON.stringify(String(v))}`);
  }
  if (params.npm_packages && params.npm_packages.length > 0 && !params.base_image.startsWith('nginx:')) {
    const pkgs = params.npm_packages.map((p) => p.trim()).join(' ');
    lines.push(`RUN npm install --no-audit --no-fund ${pkgs}`);
  }
  lines.push('LABEL gostate.managed="true"');
  return lines.join('\n') + '\n';
}

const BuildCustomImageSchema = z.object({
  base_image: z.string().min(1),
  tag: z.string().min(1).max(80),
  npm_packages: z.array(z.string()).max(20).default([]),
  env: z.record(z.string()).default({}),
  labels: z.record(z.string()).default({}),
});

const SpawnContainerSchema = z.object({
  name: z.string().regex(CONTAINER_NAME_REGEX).optional(),
  template_id: z.string().optional(),
  image: z.string().min(1).max(120).optional(),
  memory_mb: z.number().int().min(128).max(8192).optional(),
  nano_cpus: z.number().int().min(250_000_000).max(4_000_000_000).optional(),
  ttl_seconds: z.number().int().min(30).max(3600).optional(),
  env: z.record(z.string()).default({}),
});

const CreateTemplateSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(400).optional(),
  engine: z.enum(['docker', 'kiri']).default('docker'),
  base_image: z.string().min(1).max(120).default('gostate-agent:local'),
  git_ref: z.string().max(160).optional(),
  npm_packages: z.array(z.string()).max(20).default([]),
  env: z.record(z.string()).default({}),
  memory_mb: z.number().int().min(128).max(8192).default(1024),
  nano_cpus: z.number().int().min(250_000_000).max(4_000_000_000).default(1_000_000_000),
  ttl_seconds: z.number().int().min(30).max(3600).default(300),
});

function emitContainerEvent(payload: Record<string, unknown>) {
  try {
    getIo().emit('container:update', payload);
  } catch {}
}

router.get('/runtime-status', async (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const ping = await dockerClient.ping();
  let network: string | null = null;
  let managedCount = 0;

  if (ping.available) {
    network = await dockerClient.detectCurrentBackendNetwork();
    try {
      const all = await dockerClient.listContainers(true);
      managedCount = all.filter(isManagedDockerContainer).length;
    } catch {}
  }

  const activeEphemeralCount = (db.prepare(
    "SELECT COUNT(*) AS n FROM ephemeral_containers WHERE status IN ('creating', 'running')"
  ).get() as any)?.n ?? 0;

  res.json({
    available: ping.available,
    socketPath: ping.socketPath,
    engineVersion: ping.engineVersion,
    network,
    managedCount,
    activeEphemeralCount,
    allowlistedBaseImages: ALLOWLISTED_BASE_IMAGES,
    ...(ping.error ? { error: ping.error } : {}),
  });
});

router.get('/images', async (_req: AuthRequest, res: Response) => {
  const ping = await dockerClient.ping();
  if (!ping.available) {
    res.json({ available: false, images: [], error: ping.error });
    return;
  }
  try {
    const raw = await dockerClient.listImages();
    const images = raw.map((img: any) => ({
      id: String(img.Id || '').replace(/^sha256:/, '').slice(0, 12),
      tags: Array.isArray(img.RepoTags) ? img.RepoTags.filter((t: string) => t !== '<none>:<none>') : [],
      sizeBytes: Number(img.Size || 0),
      created: Number(img.Created || 0),
    }));
    res.json({ available: true, images });
  } catch (err: any) {
    res.status(502).json({ available: false, images: [], error: err?.message || 'Erro ao listar imagens' });
  }
});

router.post('/images/build-custom', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const parse = BuildCustomImageSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const check = validateCustomImageInput(parse.data);
  if (!check.valid) {
    res.status(400).json({ error: check.error });
    return;
  }

  const ping = await dockerClient.ping();
  if (!ping.available) {
    res.status(503).json({ error: `Docker/Kiri runtime indisponível: ${ping.error || 'sem socket'}` });
    return;
  }

  try {
    const dockerfile = buildSafeDockerfile(parse.data);
    const fullTag = parse.data.tag.includes(':') ? parse.data.tag : `gostate-custom:${parse.data.tag}`;
    const logs = await dockerClient.buildImage(fullTag, dockerfile, {
      'gostate.managed': 'true',
      ...parse.data.labels,
    });

    emitContainerEvent({ action: 'image_built', imageTag: fullTag });
    logAudit({
      user_id: req.user!.id,
      action: 'build_image',
      entity: 'container_image',
      detail: `${fullTag} from ${parse.data.base_image}`,
      ip: req.ip,
    });

    res.status(201).json({ ok: true, imageTag: fullTag, logs });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Falha ao construir imagem customizada' });
  }
});

router.get('/templates', (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM ephemeral_templates ORDER BY created_at DESC').all() as any[];
  res.json({
    templates: rows.map((r) => ({
      ...r,
      npm_packages: parseJSON<string[]>(r.npm_packages_json, []),
      env: parseJSON<Record<string, string>>(r.env_json, {}),
    })),
  });
});

router.post('/templates', requireRole('admin', 'tester'), (req: AuthRequest, res: Response) => {
  const parse = CreateTemplateSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  for (const pkg of parse.data.npm_packages) {
    if (!NPM_PKG_REGEX.test(pkg)) {
      res.status(400).json({ error: `Pacote npm inválido: ${pkg}` });
      return;
    }
  }
  for (const [k, v] of Object.entries(parse.data.env)) {
    if (!ENV_KEY_REGEX.test(k) || /[\r\n\0]/.test(String(v))) {
      res.status(400).json({ error: `Variável de ambiente inválida: ${k}` });
      return;
    }
  }

  const db = getDb();
  const id = uuidv4();
  const now = new Date().toISOString();
  try {
    db.prepare(`
      INSERT INTO ephemeral_templates (
        id, name, description, engine, base_image, git_ref,
        npm_packages_json, env_json, memory_mb, nano_cpus, ttl_seconds, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      parse.data.name.trim(),
      parse.data.description || null,
      parse.data.engine,
      parse.data.base_image,
      parse.data.git_ref || null,
      JSON.stringify(parse.data.npm_packages),
      JSON.stringify(parse.data.env),
      parse.data.memory_mb,
      parse.data.nano_cpus,
      parse.data.ttl_seconds,
      req.user!.id,
      now,
      now,
    );
  } catch (err: any) {
    res.status(409).json({ error: 'Já existe um template com este nome' });
    return;
  }

  const row = db.prepare('SELECT * FROM ephemeral_templates WHERE id = ?').get(id) as any;
  res.status(201).json({
    template: {
      ...row,
      npm_packages: parseJSON<string[]>(row.npm_packages_json, []),
      env: parseJSON<Record<string, string>>(row.env_json, {}),
    },
  });
});

router.delete('/templates/:id', requireRole('admin', 'tester'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM ephemeral_templates WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Template não encontrado' });
    return;
  }
  db.prepare('DELETE FROM ephemeral_templates WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

router.get('/', async (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const ping = await dockerClient.ping();
  let containers: any[] = [];

  if (ping.available) {
    try {
      const raw = await dockerClient.listContainers(true);
      containers = raw
        .filter(isManagedDockerContainer)
        .map((c: any) => {
          const cleanName = Array.isArray(c.Names) && c.Names[0] ? c.Names[0].replace(/^\//, '') : String(c.Id).slice(0, 12);
          return {
            id: String(c.Id || '').slice(0, 12),
            dockerId: c.Id,
            name: cleanName,
            image: c.Image,
            state: c.State,
            status: c.Status,
            created: c.Created,
            ports: Array.isArray(c.Ports) ? c.Ports : [],
            labels: c.Labels || {},
            managed: true,
            ephemeral: c.Labels?.['gostate.ephemeral'] === 'true',
            execId: c.Labels?.['gostate.exec_id'] || null,
          };
        });
    } catch {}
  }

  const rawRuns = db.prepare(`
    SELECT * FROM ephemeral_containers
    ORDER BY COALESCE(started_at, destroyed_at) DESC
    LIMIT 50
  `).all() as any[];

  res.json({
    available: ping.available,
    containers,
    ephemeral_runs: rawRuns.map((r) => ({
      ...r,
      host_info: parseJSON<Record<string, unknown>>(r.host_info_json, {}),
    })),
  });
});

router.post('/spawn', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const parse = SpawnContainerSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  for (const [k, v] of Object.entries(parse.data.env)) {
    if (!ENV_KEY_REGEX.test(k) || /[\r\n\0]/.test(String(v))) {
      res.status(400).json({ error: `Variável de ambiente inválida: ${k}` });
      return;
    }
  }

  const ping = await dockerClient.ping();
  if (!ping.available) {
    res.status(503).json({ error: `Docker/Kiri runtime indisponível: ${ping.error || 'sem socket'}` });
    return;
  }

  const db = getDb();
  const tpl = parse.data.template_id
    ? (db.prepare('SELECT * FROM ephemeral_templates WHERE id = ?').get(parse.data.template_id) as any)
    : null;

  const image = parse.data.image || tpl?.base_image || 'gostate-agent:local';
  const memoryMb = parse.data.memory_mb || tpl?.memory_mb || 1024;
  const nanoCpus = parse.data.nano_cpus || tpl?.nano_cpus || 1_000_000_000;
  const containerName = parse.data.name || `gostate-runner-${uuidv4().slice(0, 8)}`;
  const network = await dockerClient.detectCurrentBackendNetwork();

  const mergedEnv = {
    ...parseJSON<Record<string, string>>(tpl?.env_json, {}),
    ...parse.data.env,
    BACKEND_URL: getEnvConfig().backendUrl,
  };

  try {
    const created = await dockerClient.createContainer(containerName, {
      Image: image,
      Env: Object.entries(mergedEnv).map(([k, v]) => `${k}=${v}`),
      Labels: { 'gostate.managed': 'true', 'gostate.spawned_by': req.user!.id },
      HostConfig: {
        SecurityOpt: ['no-new-privileges:true'],
        PidsLimit: 256,
        Memory: memoryMb * 1024 * 1024,
        NanoCpus: nanoCpus,
        ...(network ? { NetworkMode: network } : {}),
      },
    });
    await dockerClient.startContainer(created.Id);
    emitContainerEvent({ action: 'spawned', dockerId: created.Id, imageTag: image, status: 'running' });

    logAudit({ user_id: req.user!.id, action: 'spawn', entity: 'container', entity_id: created.Id, detail: `${containerName} (${image})`, ip: req.ip });
    res.status(201).json({
      container: { id: created.Id.slice(0, 12), dockerId: created.Id, name: containerName, image, status: 'running' },
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erro ao criar container' });
  }
});

async function assertManagedContainer(id: string) {
  const info = await dockerClient.inspectContainer(id);
  if (!info) return { ok: false as const, status: 404 as const, error: 'Container não encontrado' };
  const name = String(info.Name || '').replace(/^\//, '');
  const managed = info.Config?.Labels?.['gostate.managed'] === 'true' || name.startsWith('gostate-');
  if (!managed) {
    return { ok: false as const, status: 403 as const, error: 'Apenas containers gerenciados pelo goState podem ser controlados' };
  }
  return { ok: true as const, info };
}

router.post('/:id/restart', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const check = await assertManagedContainer(req.params.id).catch((err: any) => ({ ok: false as const, status: 503 as const, error: err?.message || 'Runtime indisponível' }));
  if (!check.ok) { res.status(check.status).json({ error: check.error }); return; }

  await dockerClient.restartContainer(req.params.id);
  emitContainerEvent({ action: 'restarted', dockerId: req.params.id, status: 'running' });
  res.json({ ok: true, id: req.params.id });
});

router.post('/:id/stop', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const check = await assertManagedContainer(req.params.id).catch((err: any) => ({ ok: false as const, status: 503 as const, error: err?.message || 'Runtime indisponível' }));
  if (!check.ok) { res.status(check.status).json({ error: check.error }); return; }

  await dockerClient.stopContainer(req.params.id);
  emitContainerEvent({ action: 'stopped', dockerId: req.params.id, status: 'exited' });
  res.json({ ok: true, id: req.params.id });
});

router.delete('/:id', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const check = await assertManagedContainer(req.params.id).catch((err: any) => ({ ok: false as const, status: 503 as const, error: err?.message || 'Runtime indisponível' }));
  if (!check.ok) { res.status(check.status).json({ error: check.error }); return; }

  await dockerClient.removeContainer(req.params.id, true, true);
  const db = getDb();
  db.prepare(`
    UPDATE ephemeral_containers
    SET status = 'destroyed', destroyed_at = COALESCE(destroyed_at, ?), destroy_reason = COALESCE(destroy_reason, 'manual_delete')
    WHERE container_docker_id LIKE ?
  `).run(new Date().toISOString(), `${req.params.id}%`);
  emitContainerEvent({ action: 'destroyed', dockerId: req.params.id, status: 'destroyed' });
  res.json({ ok: true, id: req.params.id });
});

export default router;
