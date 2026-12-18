import cron from 'node-cron';
import { v4 as uuidv4 } from 'uuid';
import { cronMatchesDate } from './cron-match';
import { cleanupOldArtifacts } from './artifact-cleanup';
import { getDb } from '../db/schema';
import { getIo } from '../realtime/gateway';
import { drainExecutionQueue } from '../modules/execution-engine/queue-dispatcher';
import { createExecutionBatch } from '../modules/execution-engine/batch.service';
import { parseJSON } from '../shared/utils';

interface ScheduleRow {
  id: string;
  label: string;
  cron: string;
  last_run: string | null;
  browsers: string | null;
  test_plan_id: string | null;
  test_case_id: string | null;
  project_id: string | null;
  environment_id: string | null;
  agent_id: string | null;
}

interface PlanRow {
  id: string;
  project_id: string;
  test_case_ids: string | null;
  max_parallel: number | null;
}

let started = false;

function getIoOptional(): ReturnType<typeof getIo> | null {
  try {
    return getIo();
  } catch {
    // Socket.IO is not initialized when runDueSchedules runs in isolated unit tests
    return null;
  }
}

export function startCronRunner(): void {
  if (started) return;
  started = true;

  cron.schedule('* * * * *', () => {
    try {
      runDueSchedules();
    } catch (err) {
      console.error('[CRON] Erro ao executar schedules:', err);
    }
  });

  cron.schedule('0 3 * * *', () => {
    try {
      cleanupOldArtifacts();
    } catch (err) {
      console.error('[CRON] Erro ao limpar artefatos:', err);
    }
  });

  console.log('[CRON] Scheduler iniciado — verificando a cada minuto');
  console.log('[CRON] Cleanup de artefatos agendado — 03:00 diariamente');
}

export function runDueSchedules(nowDate = new Date()): void {
  const db = getDb();
  const schedules = db.prepare('SELECT * FROM schedules WHERE enabled = 1').all() as ScheduleRow[];

  for (const sched of schedules) {
    if (!isScheduleDue(sched, nowDate)) continue;

    const adminUser = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: string } | undefined;
    if (!adminUser) continue;

    const now = nowDate.toISOString();
    const browsers = parseJSON<string[]>(sched.browsers, ['chromium']);
    const browsersJson = JSON.stringify(browsers);
    const io = getIoOptional();

    if (sched.test_plan_id) {
      const plan = db.prepare('SELECT id, project_id, test_case_ids, max_parallel FROM test_plans WHERE id = ?').get(
        sched.test_plan_id,
      ) as PlanRow | undefined;
      if (!plan) {
        console.warn(`[CRON] Schedule "${sched.label}" — plano ${sched.test_plan_id} não encontrado`);
        continue;
      }

      const tcIds = parseJSON<string[]>(plan.test_case_ids, []);
      if (tcIds.length === 0) {
        console.warn(`[CRON] Schedule "${sched.label}" — plano sem casos de teste`);
        continue;
      }

      const validBrowsers = browsers.filter(
        (b): b is 'chromium' | 'firefox' | 'webkit' => b === 'chromium' || b === 'firefox' || b === 'webkit',
      );
      const batchRes = createExecutionBatch(db, adminUser.id, {
        project_id: plan.project_id,
        test_plan_id: plan.id,
        label: `Agendamento: ${sched.label}`,
        trigger_source: 'schedule',
        max_parallel: Math.max(1, Number(plan.max_parallel || 1)),
        environment_id: sched.environment_id || null,
        browsers: validBrowsers.length > 0 ? validBrowsers : ['chromium'],
        video_enabled: false,
        screenshot_enabled: true,
        timeout: 60000,
      });

      if ('error' in batchRes) {
        console.warn(`[CRON] Schedule "${sched.label}" falhou ao criar lote: ${batchRes.error}`);
        continue;
      }

      db.prepare('UPDATE executions SET schedule_id = ? WHERE batch_id = ?').run(sched.id, batchRes.batch.id);
      db.prepare('UPDATE schedules SET last_run = ? WHERE id = ?').run(now, sched.id);

      io?.emit('plan:started', {
        planId: plan.id,
        batchId: batchRes.batch.id,
        executionIds: batchRes.executionIds,
        total: batchRes.executionIds.length,
      });
      console.log(`[CRON] Schedule "${sched.label}" (plano) enfileirado → ${batchRes.executionIds.length} execuções`);
      continue;
    }

    const id = uuidv4();
    const schedScriptId: string | null = (() => {
      if (sched.test_case_id || !sched.project_id) return null;
      const s = db
        .prepare('SELECT id FROM scripts WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(sched.project_id) as { id: string } | undefined;
      return s?.id || null;
    })();

    db.transaction(() => {
      db.prepare(
        `
        INSERT INTO executions (
          id, test_case_id, script_id, environment_id, agent_id, triggered_by,
          status, trigger_source, video_enabled, screenshot_enabled, browsers, created_at, schedule_id
        ) VALUES (?, ?, ?, ?, ?, ?, 'queued', 'schedule', 0, 1, ?, ?, ?)
      `,
      ).run(
        id,
        sched.test_case_id || null,
        schedScriptId || null,
        sched.environment_id || null,
        sched.agent_id || null,
        adminUser.id,
        browsersJson,
        now,
        sched.id,
      );

      db.prepare('UPDATE schedules SET last_run = ? WHERE id = ?').run(now, sched.id);
    })();

    const queuedRow = db.prepare('SELECT * FROM executions WHERE id = ?').get(id);
    if (queuedRow) io?.emit('exec:created', queuedRow);
    const drainResult = drainExecutionQueue(db, io);
    console.log(`[CRON] Schedule "${sched.label}" enfileirado → exec ${id} (dispatched=${drainResult.dispatched})`);
  }
}

function isScheduleDue(sched: ScheduleRow, now = new Date()): boolean {
  if (!cronMatchesDate(sched.cron || '', now)) return false;
  if (!sched.last_run) return true;
  return Math.floor(new Date(sched.last_run).getTime() / 60000) !== Math.floor(now.getTime() / 60000);
}
