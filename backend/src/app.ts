import { verifyArtifactToken } from './shared/artifact-url';
import { authenticate } from './shared/middleware/auth';
import { projectScope } from './shared/middleware/project-scope';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import { errorHandler, notFound } from './shared/middleware/error';
import { getDb } from './db/schema';
import authRoutes from './modules/auth/auth.routes';
import usersRoutes from './modules/users/users.routes';
import projectsRoutes from './modules/projects/projects.routes';
import suitesRoutes from './modules/suites/suites.routes';
import testcasesRoutes, { directTestCaseRoutes } from './modules/testcases/testcases.routes';
import scriptsRoutes from './modules/scripts/scripts.routes';
import agentsRoutes from './modules/agents/agents.routes';
import executionsRoutes from './modules/executions/executions.routes';
import schedulesRoutes from './modules/schedules/schedules.routes';
import integrationsRoutes from './modules/integrations/integrations.routes';
import statsRoutes from './modules/stats/stats.routes';
import { dashboardRoutes } from './modules/stats/dashboard.routes';
import testPlansRoutes from './modules/test-plans/test-plans.routes';
import environmentsRoutes from './modules/environments/environments.routes';
import ephemeralEnvironmentsRoutes from './modules/ephemeral-environments/ephemeral-environments.routes';
import { ephemeralRunsRoutes, ephemeralWorkerRoutes } from './modules/ephemeral-environments/runs.routes';
import { essenceCatalogRoutes } from './modules/qa-authoring/essence-catalog.routes';
import projectMembersRoutes from './modules/projects/project-members.routes';
import auditRoutes from './modules/audit/audit.routes';
import adminRoutes from './modules/admin/admin.routes';
import apiTokensRoutes from './modules/api-tokens/api-tokens.routes';
import qaAuthoringRoutes from './modules/qa-authoring/http/qa-authoring.routes';
import batchesRoutes from './modules/execution-engine/batches.routes';
import fixturesRoutes from './modules/execution-engine/fixtures.routes';
import qaHubRoutes from './modules/qa-hub/qa-hub.routes';
import { verifyQaMediaToken, normalizeRelativePath } from './modules/qa-hub/qa-media';
import cicdRoutes from './modules/cicd/cicd.routes';
import { resolveCorsOrigin } from './platform/env-config';
import { authLimiter, heavyMutationLimiter, readApiLimiter } from './platform/rate-limits';
import containersRoutes from './modules/container-runtime/containers.routes';
import { pulseRoutes, searchRoutes } from './modules/stats/pulse.routes';

const SAFE_EXEC_ARTIFACT_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const INLINE_SAFE_ARTIFACT_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.webm', '.mp4']);

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function createApp() {
  const app = express();

  app.disable('etag');
  app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: false,
    xContentTypeOptions: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'sameorigin' },
  }));
  const corsOrigin = resolveCorsOrigin(process.env.CORS_ORIGIN);
  if (corsOrigin === '*' && process.env.NODE_ENV === 'production') {
    console.error('[goState] FATAL: CORS_ORIGIN not set in production. Set CORS_ORIGIN explicitly. Refusing to start with wildcard origin.');
    process.exit(1);
  }
  app.use(cors({
    origin: corsOrigin,
    credentials: corsOrigin !== '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Agent-Token', 'X-Auth-Mode'],
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api', (req, res, next) => {
    const isCacheableAsset =
      req.path.startsWith('/cicd/badges/') ||
      req.path.startsWith('/qa-hub/media/') ||
      req.path.startsWith('/artifacts/');
    if (!isCacheableAsset) {
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  // Reject malformed percent-encoded URLs cleanly with 400 before routing
  app.use((req, res, next) => {
    try {
      decodeURIComponent(req.path);
    } catch {
      res.status(400).json({ error: 'URI malformada' });
      return;
    }
    next();
  });

  // Global rate limiters (auth, heavy mutations, read APIs)
  app.use('/api/auth/login', authLimiter);
  app.use('/api/executions', heavyMutationLimiter);
  app.use('/api/batches', heavyMutationLimiter);
  app.use('/api/containers', heavyMutationLimiter);
  app.use('/api/qa-hub/sync', heavyMutationLimiter);
  app.use('/api/qa-authoring/inspect-selectors', heavyMutationLimiter);
  app.use('/api/qa-authoring/ai-validate', heavyMutationLimiter);
  app.use('/api/scripts', heavyMutationLimiter);
  app.use('/api/', readApiLimiter);

  // Artifacts are exposed only through authorized or scoped signed URLs.

  app.get('/api/health', (_req, res) => {
    try {
      const db = getDb();
      const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
      if (!row || row.ok !== 1) throw new Error('DB check failed');
      res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version || '1.0.0',
        uptime: Math.round(process.uptime()),
        db: 'ok',
      });
    } catch (err) {
      res.status(503).json({
        status: 'error',
        timestamp: new Date().toISOString(),
        db: 'unavailable',
        error: err instanceof Error ? err.message : 'unknown',
      });
    }
  });

  app.use('/api', (req, res, next) => {
    const artifactPath = req.path.match(/^\/artifacts\/([^/]+)\/([^/]+)$/);
    if (artifactPath && verifyArtifactToken(req.query.artifact_token, artifactPath[1], artifactPath[2])) { next(); return; }
    if (req.path.startsWith('/qa-fixtures') || req.path.startsWith('/cicd/badges/')) { next(); return; }
    if (req.path.startsWith('/qa-hub/media/')) {
      const decoded = safeDecodeURIComponent(req.path.slice('/qa-hub/media/'.length));
      if (decoded === null) {
        res.status(400).json({ error: 'URI de mídia malformada' });
        return;
      }
      const relMediaPath = normalizeRelativePath(decoded);
      if (verifyQaMediaToken(req.query.media_token, relMediaPath)) { next(); return; }
    }
    if (req.path === '/auth/login' || (req.headers['x-agent-token'] && /^\/executions\/[^/]+\/(status|artifacts)$/.test(req.path))) { next(); return; }
    authenticate(req, res, () => projectScope(req, res, next));
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/qa-authoring', qaAuthoringRoutes);
  app.use('/api/qa-fixtures', (_req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline'; frame-ancestors 'self'");
    next();
  }, fixturesRoutes);
  app.use('/api/qa-hub', qaHubRoutes);
  app.use('/api/batches', batchesRoutes);
  app.use('/api/cicd', cicdRoutes);
  app.use('/api/containers', containersRoutes);
  app.use('/api/pulse', pulseRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/testcases', directTestCaseRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/projects/:projectId/suites', suitesRoutes);
  app.use('/api/suites/:suiteId/testcases', testcasesRoutes);
  app.use('/api/scripts', scriptsRoutes);
  app.use('/api/agents', agentsRoutes);
  app.use('/api/executions', executionsRoutes);
  app.use('/api/schedules', schedulesRoutes);
  app.use('/api/integrations', integrationsRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/test-plans', testPlansRoutes);
  app.use('/api/projects/:projectId/environments', environmentsRoutes);
  app.use('/api/projects/:projectId/ephemeral-profile', ephemeralEnvironmentsRoutes);
  app.use('/api/projects/:projectId/qa-catalog', essenceCatalogRoutes);
  app.use('/api/projects/:projectId/ephemeral-runs', ephemeralRunsRoutes);
  app.use('/api/ephemeral-worker', ephemeralWorkerRoutes);
  app.use('/api/projects/:projectId/members', projectMembersRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/me/tokens', apiTokensRoutes);

  app.use('/api/artifacts/:execId/:filename', (req, res) => {
    const execId = String(req.params.execId || '');
    if (!SAFE_EXEC_ARTIFACT_ID_REGEX.test(execId)) {
      res.status(400).json({ error: 'ID de execução inválido' });
      return;
    }
    const sanitizedFilename = path.basename(req.params.filename);
    if (!sanitizedFilename || sanitizedFilename !== req.params.filename || sanitizedFilename.includes('..') || /[\\/\0]/.test(sanitizedFilename)) {
      res.status(400).json({ error: 'Nome de arquivo inválido' });
      return;
    }
    const ext = path.extname(sanitizedFilename).toLowerCase();
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const safeDispositionName = sanitizedFilename.replace(/["\\\r\n]/g, '_');
    res.setHeader(
      'Content-Disposition',
      INLINE_SAFE_ARTIFACT_EXTS.has(ext)
        ? `inline; filename="${safeDispositionName}"`
        : `attachment; filename="${safeDispositionName}"`,
    );

    const filePath = path.join(__dirname, '..', 'data', 'artifacts', `exec_${execId}`, sanitizedFilename);
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        const maybeStatus = (err as { statusCode?: unknown }).statusCode;
        const statusCode = typeof maybeStatus === 'number' ? maybeStatus : 404;
        res.status(statusCode).json({ error: 'Artefato não encontrado' });
      }
    });
  });

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
