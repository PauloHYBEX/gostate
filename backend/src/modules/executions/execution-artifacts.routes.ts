import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { signArtifactUrl } from '../../shared/artifact-url';
import { parseJSON, redactSecrets } from '../../shared/utils';
import { queryCache } from '../../platform/query-cache';
import { notifyVideoUploadedForExecution } from '../container-runtime/ephemeral-orchestrator';
import { listRecentArtifacts } from './executions.repository';
import { authenticateAgentOrUser, getIoOptional, validateExecIdParam } from './executions.service';

const ARTIFACTS_DIR = path.join(__dirname, '..', '..', '..', 'data', 'artifacts');
if (!fs.existsSync(ARTIFACTS_DIR)) {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

const ALLOWED_ARTIFACT_EXTENSIONS = [
  '.mp4',
  '.webm',
  '.png',
  '.jpg',
  '.jpeg',
  '.zip',
  '.json',
  '.html',
  '.txt',
  '.log',
  '.trace',
];

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const execDir = path.join(ARTIFACTS_DIR, `exec_${req.params.id}`);
    if (!fs.existsSync(execDir)) {
      fs.mkdirSync(execDir, { recursive: true });
    }
    cb(null, execDir);
  },
  filename: (_req, file, cb) => {
    const sanitized = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, sanitized);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_ARTIFACT_EXTENSIONS.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Tipo de arquivo não permitido: ${ext}`));
    }
  },
});

const router = Router();

router.get(
  '/artifacts/recent',
  authenticate,
  requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined, { allowMissing: true }),
  (req: AuthRequest, res: Response) => {
    const db = getDb();
    const projectId =
      typeof req.query.project_id === 'string' && req.query.project_id.trim()
        ? req.query.project_id.trim()
        : undefined;
    const rawLimit = parseInt(String(req.query.limit ?? '60'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(500, Math.max(1, rawLimit)) : 60;

    const rows = listRecentArtifacts(db, {
      projectId,
      limit,
      userId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
    });

    const artifacts = rows.map((row) =>
      signArtifactUrl({
        ...row,
        url: row.url || `/api/artifacts/${row.execution_id}/${row.filename}`,
      }),
    );

    res.json({ artifacts });
  },
);

router.post(
  '/:id/artifacts',
  validateExecIdParam,
  authenticateAgentOrUser,
  upload.single('file'),
  (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: 'Arquivo não enviado' });
      return;
    }

    const db = getDb();
    const execution = db.prepare('SELECT id FROM executions WHERE id = ?').get(req.params.id) as { id: string } | undefined;
    if (!execution) {
      res.status(404).json({ error: 'Execução não encontrada' });
      return;
    }

    const type = String(req.body.type || 'screenshot');
    const id = uuidv4();
    const relPath = path.join('artifacts', `exec_${req.params.id}`, req.file.filename);
    const url = `/api/artifacts/${req.params.id}/${req.file.filename}`;
    const size = req.file.size;
    const createdAt = new Date().toISOString();
    const timestampMs = Number(req.body.timestamp_ms) || Date.now();

    db.prepare(
      'INSERT INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, req.params.id, type, req.file.filename, relPath, url, size);

    if (type === 'video') {
      notifyVideoUploadedForExecution(req.params.id);
    }
    if (type === 'video' || type === 'screenshot') {
      queryCache.invalidatePrefix('qa-hub:');
    }

    if (type === 'json_report' && req.file.filename.toLowerCase().endsWith('api-metrics.json')) {
      try {
        const rawMetrics = fs.readFileSync(req.file.path, 'utf8');
        const parsedMetrics = parseJSON<unknown>(rawMetrics, null);
        if (Array.isArray(parsedMetrics)) {
          db.prepare('UPDATE executions SET api_metrics = ? WHERE id = ?').run(JSON.stringify(parsedMetrics), req.params.id);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[Artifacts] Falha ao ler api-metrics.json (${req.params.id}):`, redactSecrets(msg));
      }
    }

    const artifact = {
      id,
      execution_id: req.params.id,
      type,
      filename: req.file.filename,
      url,
      size_bytes: size,
      created_at: createdAt,
      timestamp_ms: timestampMs,
    };

    const signed = signArtifactUrl(artifact);
    getIoOptional()?.emit('exec:artifact', { execId: req.params.id, artifact: signed });

    res.status(201).json({ artifact: signed });
  },
);

export default router;
