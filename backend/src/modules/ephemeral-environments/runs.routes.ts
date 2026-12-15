import { Router, raw } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { getDb } from '../../db/schema';
import { AuthRequest, requireProjectAccess, requireRole } from '../../shared/middleware/auth';
import { ephemeralProfileSchema } from './profile';

const scenarioIds = ['2127-CT01', '2127-CT02', '2127-CT03'] as const;
const historyPageSize = 5;
const mediaRoot = path.resolve(__dirname, '../../../data/ephemeral-media');
const liveFrames = new Map<string, { image: string; capturedAt: number }>();
const videoPath = (id: string) => path.join(mediaRoot, id + '.webm');
const resultSchema = z.object({
  state: z.enum(['blocked', 'passed', 'failed']),
  message: z.string().trim().min(1).max(400),
  scenarios: z.array(z.object({
    id: z.enum(scenarioIds),
    status: z.enum(['passed', 'failed', 'skipped']),
  }).strict()).max(3),
  cleanupAt: z.string().datetime().nullable(),
  screenshot: z.string().max(1500000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/).nullable(),
}).strict().superRefine((result, ctx) => {
  if (new Set(result.scenarios.map(scenario => scenario.id)).size !== result.scenarios.length ||
      (result.state === 'passed' && (result.scenarios.length !== scenarioIds.length ||
        result.scenarios.some(scenario => scenario.status !== 'passed')))) {
    ctx.addIssue({ code: 'custom', message: 'Os resultados devem identificar os três cenários sem duplicidade.' });
  }
});

type RunRow = {
  id: string;
  state: string;
  created_at: string;
  finished_at: string | null;
  profile_json: string;
  result_json: string | null;
};

function summary(row: Pick<RunRow, 'id' | 'state' | 'created_at' | 'finished_at'>) {
  return { id: row.id, state: row.state, createdAt: row.created_at, finishedAt: row.finished_at };
}

function detail(row: RunRow) {
  return {
    ...summary(row),
    profile: JSON.parse(row.profile_json),
    result: row.result_json ? JSON.parse(row.result_json) : null,
    hasVideo: existsSync(videoPath(row.id)),
  };
}

function expireClaims() {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 20 * 60 * 1000).toISOString();
  getDb().prepare(`UPDATE ephemeral_runs SET state = 'failed', finished_at = ?, result_json = ?
    WHERE state = 'preparing' AND claimed_at < ?`)
    .run(now.toISOString(), JSON.stringify({ message: 'O trabalhador não retornou o resultado no prazo.', scenarios: [], cleanupAt: null, screenshot: null }), cutoff);
}

export const ephemeralRunsRoutes = Router({ mergeParams: true });
ephemeralRunsRoutes.get('/', requireProjectAccess('viewer'), (req, res) => {
  expireClaims();
  const row = getDb().prepare('SELECT * FROM ephemeral_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(req.params.projectId) as RunRow | undefined;
  res.json({ run: row ? detail(row) : null });
});

ephemeralRunsRoutes.get('/history', requireProjectAccess('viewer'), (req: AuthRequest, res) => {
  const offset = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).safeParse(req.query.offset ?? 0);
  if (!offset.success) { res.status(400).json({ error: 'Página inválida.' }); return; }
  expireClaims();
  const db = getDb();
  const rows = db.prepare(`SELECT id, state, created_at, finished_at FROM ephemeral_runs
    WHERE project_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(req.params.projectId, historyPageSize + 1, offset.data) as RunRow[];
  const active = Boolean(db.prepare("SELECT 1 FROM ephemeral_runs WHERE project_id = ? AND state IN ('queued','preparing')")
    .get(req.params.projectId));
  const canStart = req.projectRole === 'editor' || req.projectRole === 'admin';
  const hasMore = rows.length > historyPageSize;
  res.json({
    runs: rows.slice(0, historyPageSize).map(summary),
    nextOffset: hasMore ? offset.data + historyPageSize : null,
    active,
    canStart,
  });
});

ephemeralRunsRoutes.get('/:runId', requireProjectAccess('viewer'), (req, res) => {
  expireClaims();
  const row = getDb().prepare('SELECT * FROM ephemeral_runs WHERE project_id = ? AND id = ?')
    .get(req.params.projectId, req.params.runId) as RunRow | undefined;
  if (!row) { res.status(404).json({ error: 'Execução não encontrada neste projeto.' }); return; }
  res.json({ run: detail(row) });
});

ephemeralRunsRoutes.get('/:runId/live', requireProjectAccess('viewer'), (req, res) => {
  const run = getDb().prepare("SELECT id FROM ephemeral_runs WHERE project_id = ? AND id = ? AND state = 'preparing'")
    .get(req.params.projectId, req.params.runId) as { id: string } | undefined;
  const frame = run && liveFrames.get(run.id);
  res.set('Cache-Control', 'no-store').json({ frame: frame && Date.now() - frame.capturedAt < 12000 ? frame : null });
});

ephemeralRunsRoutes.get('/:runId/video', requireProjectAccess('viewer'), (req, res) => {
  const run = getDb().prepare("SELECT id FROM ephemeral_runs WHERE project_id = ? AND id = ? AND finished_at IS NOT NULL")
    .get(req.params.projectId, req.params.runId) as { id: string } | undefined;
  if (!run || !existsSync(videoPath(run.id))) { res.status(404).json({ error: 'Vídeo indisponível.' }); return; }
  res.set('Cache-Control', 'private, no-store').type('video/webm').sendFile(videoPath(run.id));
});

ephemeralRunsRoutes.post('/', requireProjectAccess('editor'), (req, res) => {
  expireClaims();
  const db = getDb();
  const profile = db.prepare('SELECT profile_json FROM ephemeral_environment_profiles WHERE project_id = ?')
    .get(req.params.projectId) as { profile_json: string } | undefined;
  if (!profile) { res.status(409).json({ error: 'Salve o perfil e as revisões antes de solicitar a execução.' }); return; }
  const create = db.transaction(() => {
    if (db.prepare("SELECT 1 FROM ephemeral_runs WHERE project_id = ? AND state IN ('queued','preparing')").get(req.params.projectId)) return null;
    const id = randomUUID();
    db.prepare("INSERT INTO ephemeral_runs (id, project_id, profile_json, state, created_at) VALUES (?, ?, ?, 'queued', ?)")
      .run(id, req.params.projectId, profile.profile_json, new Date().toISOString());
    return id;
  });
  const id = create.immediate();
  if (!id) { res.status(409).json({ error: 'Já existe uma execução efêmera em andamento neste projeto.' }); return; }
  res.status(202).json({ id, state: 'queued' });
});

export const ephemeralWorkerRoutes = Router();
ephemeralWorkerRoutes.use(requireRole('admin'));

function isPreparing(id: string) {
  return z.string().uuid().safeParse(id).success &&
    Boolean(getDb().prepare("SELECT id FROM ephemeral_runs WHERE id = ? AND state = 'preparing'").get(id));
}

ephemeralWorkerRoutes.put('/:id/live', (req, res) => {
  const image = z.string().max(400000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).safeParse(req.body.image);
  if (!image.success) { res.status(422).json({ error: 'Quadro inválido.' }); return; }
  if (!isPreparing(req.params.id)) { res.status(409).json({ error: 'Execução fora da fase ativa.' }); return; }
  for (const [id, frame] of liveFrames) if (Date.now() - frame.capturedAt >= 12000) liveFrames.delete(id);
  liveFrames.set(req.params.id, { image: image.data, capturedAt: Date.now() });
  res.sendStatus(204);
});

ephemeralWorkerRoutes.put('/:id/video', raw({ type: 'video/webm', limit: '32mb' }), (req, res) => {
  if (!isPreparing(req.params.id)) { res.status(409).json({ error: 'Execução fora da fase ativa.' }); return; }
  if (!Buffer.isBuffer(req.body) || req.body.length < 4 || req.body.readUInt32BE(0) !== 0x1a45dfa3) {
    res.status(422).json({ error: 'Gravação WebM inválida.' }); return;
  }
  mkdirSync(mediaRoot, { recursive: true });
  const file = videoPath(req.params.id);
  writeFileSync(file + '.tmp', req.body);
  renameSync(file + '.tmp', file);
  res.sendStatus(204);
});

ephemeralWorkerRoutes.post('/claim', (_req, res) => {
  expireClaims();
  const db = getDb();
  const claim = db.transaction(() => {
    const run = db.prepare("SELECT * FROM ephemeral_runs WHERE state = 'queued' ORDER BY created_at LIMIT 1").get() as RunRow | undefined;
    if (!run) return null;
    const profile = ephemeralProfileSchema.parse(JSON.parse(run.profile_json));
    db.prepare("UPDATE ephemeral_runs SET state = 'preparing', claimed_at = ? WHERE id = ?").run(new Date().toISOString(), run.id);
    return { id: run.id, profile };
  });
  res.json({ job: claim.immediate() });
});

ephemeralWorkerRoutes.put('/:id/result', (req, res) => {
  const parsed = resultSchema.safeParse(req.body);
  if (!parsed.success) { res.status(422).json({ error: 'Resultado inválido.' }); return; }
  const result = parsed.data;
  const updated = getDb().prepare("UPDATE ephemeral_runs SET state = ?, result_json = ?, finished_at = ? WHERE id = ? AND state = 'preparing'")
    .run(result.state, JSON.stringify(result), new Date().toISOString(), req.params.id);
  if (!updated.changes) { res.status(409).json({ error: 'A execução não está disponível para receber resultado.' }); return; }
  liveFrames.delete(req.params.id);
  res.json({ state: result.state });
});
