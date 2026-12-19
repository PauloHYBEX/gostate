import { Router, Response } from 'express';
import { z } from 'zod';
import { getDb } from '../../../db/schema';
import { requireRole, AuthRequest } from '../../../shared/middleware/auth';
import { canAccessProject } from '../../../shared/middleware/project-scope';
import { buildGuidedCase } from '../application/build-guided-case';
import { inspectSelectorsForUrl } from '../application/selector-inspector.service';
import { validateTestCaseQuality } from '../application/case-validator.service';
import { getMaskedAiConfig, testAiConfiguration, updateAiConfig, validateCaseWithAi } from '../application/ai-validator.service';
import { generateFromEssenceRoutine, listEssenceRoutines } from '../application/essence-routines.service';
import { queryCache } from '../../../platform/query-cache';

const router = Router();

// Preserved legacy guided preview endpoint
router.post('/preview', (req, res) => {
  try { res.json(buildGuidedCase(req.body)); }
  catch (error) { res.status(422).json({ error: error instanceof Error ? error.message : 'Revise os campos do cenário' }); }
});

const InspectSelectorsSchema = z.object({
  url: z.string().min(1).max(1000),
  customSelector: z.string().max(400).optional(),
  targetHint: z.string().max(300).optional(),
});

router.post('/inspect-selectors', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const parse = InspectSelectorsSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  try {
    const result = await inspectSelectorsForUrl(parse.data);
    res.json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Falha ao inspecionar seletores da URL' });
  }
});

const ValidateCaseSchema = z.object({
  title: z.string().max(300).optional(),
  url: z.string().max(1000).optional(),
  browser: z.string().max(60).optional(),
  steps: z.array(z.unknown()).optional(),
  gherkin: z.string().max(50000).optional(),
  script: z.string().max(100000).optional(),
  selector: z.string().max(500).optional(),
  automationBase: z.record(z.unknown()).optional(),
});

router.post('/validate-case', (req: AuthRequest, res: Response) => {
  const parse = ValidateCaseSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  res.json(validateTestCaseQuality(parse.data));
});

router.get('/ai-config', (_req: AuthRequest, res: Response) => {
  res.json({ config: getMaskedAiConfig(getDb()) });
});

const UpdateAiConfigSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(['local-heuristic', 'openai', 'gemini', 'anthropic', 'ollama']).optional(),
  model: z.string().max(160).optional(),
  baseUrl: z.string().max(500).optional(),
  temperature: z.number().min(0).max(2).optional(),
  apiKey: z.string().max(500).optional(),
  ai_api_key: z.string().max(500).optional(),
  clearApiKey: z.boolean().optional(),
});

router.put('/ai-config', requireRole('admin'), (req: AuthRequest, res: Response) => {
  const parse = UpdateAiConfigSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const db = getDb();
  const config = updateAiConfig(db, parse.data);
  queryCache.invalidate('admin:overview');
  res.json({ config });
});

const TestAiConfigSchema = z.object({
  provider: z.enum(['local-heuristic', 'openai', 'gemini', 'anthropic', 'ollama']).optional(),
  model: z.string().max(160).optional(),
  baseUrl: z.string().max(500).optional(),
  temperature: z.number().min(0).max(2).optional(),
  apiKey: z.string().max(500).optional(),
  ai_api_key: z.string().max(500).optional(),
}).optional();

router.post('/ai-config/test', requireRole('admin'), async (req: AuthRequest, res: Response) => {
  const parse = TestAiConfigSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const result = await testAiConfiguration(getDb(), parse.data);
  res.json(result);
});

router.post('/ai-validate', requireRole('admin', 'tester'), async (req: AuthRequest, res: Response) => {
  const parse = ValidateCaseSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const result = await validateCaseWithAi(getDb(), parse.data);
  res.json(result);
});

router.get('/essence-routines', (_req: AuthRequest, res: Response) => {
  res.json({ routines: listEssenceRoutines(getDb()) });
});

const FromEssenceRoutineSchema = z.object({
  routineId: z.string().min(1).max(120),
  projectId: z.string().uuid().optional(),
  suiteId: z.string().uuid().optional(),
  baseUrl: z.string().max(500).optional(),
  title: z.string().max(240).optional(),
  save: z.boolean().default(false),
});

router.post('/from-essence-routine', (req: AuthRequest, res: Response) => {
  const parse = FromEssenceRoutineSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const db = getDb();
  let targetProjectId: string | undefined = parse.data.projectId;
  if (parse.data.suiteId) {
    const suite = db.prepare('SELECT id, project_id FROM suites WHERE id = ?').get(parse.data.suiteId) as { id: string; project_id: string } | undefined;
    if (!suite) {
      res.status(404).json({ error: 'Suite não encontrada' });
      return;
    }
    if (targetProjectId && targetProjectId !== suite.project_id) {
      res.status(400).json({ error: 'Suite não pertence ao projeto informado' });
      return;
    }
    targetProjectId = suite.project_id;
  }
  if (parse.data.save && !parse.data.suiteId) {
    res.status(400).json({ error: 'suiteId é obrigatório quando save=true' });
    return;
  }
  if (targetProjectId || parse.data.save) {
    if (!canAccessProject(req.user!, targetProjectId, Boolean(parse.data.save))) {
      res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
      return;
    }
  }
  try {
    const generated = generateFromEssenceRoutine(db, req.user!.id, parse.data);
    res.status(parse.data.save ? 201 : 200).json(generated);
  } catch (err: unknown) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Falha ao gerar caso a partir da rotina Essence' });
  }
});

export default router;
