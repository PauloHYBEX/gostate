import { compileGraphToPlaywright, compileStepsToPlaywright } from './test-compiler';
import Database from 'better-sqlite3';
import { Server as SocketServer } from 'socket.io';
import { parseJSON } from './utils';

export interface DispatchConfig {
  execId: string;
  test_case_id: string | null;
  script_id: string | null;
  scriptContent?: string;
  steps?: unknown[];
  browsers: string[];
  videoEnabled: boolean;
  screenshotEnabled: boolean;
  timeout?: number;
  env?: Record<string, string>;
  automationBase?: Record<string, unknown> | null;
}

interface StoredExecutionMeta {
  environment_id: string | null;
  timeout: number | null;
  automation_base_override: string | null;
}

interface EnvironmentVariableItem {
  key: string;
  value: string;
}

/**
 * Compiles steps/script and emits exec:dispatch to the assigned agent.
 * Updates agent status to 'busy' only when active slots reach max_concurrent.
 * Returns true if dispatched, false if compilation failed.
 */
export function dispatchToAgent(
  db: Database.Database,
  io: Pick<SocketServer, 'emit' | 'to'> | null | undefined,
  agentId: string,
  config: DispatchConfig,
): boolean {
  if (!config.scriptContent?.trim() && config.script_id) {
    config.scriptContent =
      (db.prepare('SELECT content FROM scripts WHERE id = ?').get(config.script_id) as { content?: string } | undefined)
        ?.content || '';
  }
  if (
    !config.scriptContent?.trim() &&
    config.test_case_id &&
    (!config.steps || (Array.isArray(config.steps) && !config.steps.length))
  ) {
    const rawSteps = (
      db.prepare('SELECT steps FROM test_cases WHERE id = ?').get(config.test_case_id) as { steps?: string } | undefined
    )?.steps;
    config.steps = parseJSON<unknown[]>(rawSteps, []);
  }
  const storedExecution = db
    .prepare('SELECT environment_id, timeout, automation_base_override FROM executions WHERE id = ?')
    .get(config.execId) as StoredExecutionMeta | undefined;
  if (storedExecution?.environment_id && !config.env) {
    const environment = db
      .prepare('SELECT variables FROM environments WHERE id = ?')
      .get(storedExecution.environment_id) as { variables?: string } | undefined;
    config.env = Object.fromEntries(
      parseJSON<EnvironmentVariableItem[]>(environment?.variables, []).map((v) => [v.key, v.value]),
    );
  }

  let mergedAutomationBase = config.automationBase ?? null;
  if (!mergedAutomationBase && config.test_case_id) {
    const tcRow = db.prepare('SELECT automation_base FROM test_cases WHERE id = ?').get(config.test_case_id) as
      | { automation_base?: string }
      | undefined;
    const baseObj = parseJSON<Record<string, unknown>>(tcRow?.automation_base, {});
    const overrideObj = parseJSON<Record<string, unknown>>(storedExecution?.automation_base_override, {});
    if (Object.keys(baseObj).length > 0 || Object.keys(overrideObj).length > 0) {
      mergedAutomationBase = { ...baseObj, ...overrideObj };
    }
  }
  if (
    mergedAutomationBase &&
    !config.scriptContent?.trim() &&
    typeof mergedAutomationBase.customScript === 'string' &&
    mergedAutomationBase.customScript.trim()
  ) {
    config.scriptContent = mergedAutomationBase.customScript;
  }

  const dispatchEnv = {
    ...(config.env ?? {}),
    ...(mergedAutomationBase ? { GOSTATE_AUTOMATION_BASE: JSON.stringify(mergedAutomationBase) } : {}),
  };
  config.timeout = config.timeout ?? storedExecution?.timeout ?? 60000;

  let scriptContent: string;
  try {
    scriptContent =
      config.scriptContent?.trim() ||
      (Array.isArray(config.steps)
        ? compileStepsToPlaywright(config.steps as Parameters<typeof compileStepsToPlaywright>[0])
        : compileGraphToPlaywright(config.steps as unknown as Parameters<typeof compileGraphToPlaywright>[0]));
  } catch (error) {
    db.prepare("UPDATE executions SET status = 'error', logs = ?, finished_at = datetime('now') WHERE id = ?").run(
      error instanceof Error ? error.message : String(error),
      config.execId,
    );
    io?.emit('exec:finished', { id: config.execId, status: 'error' });
    return false;
  }

  const agent = db.prepare('SELECT id, max_concurrent, status FROM agents WHERE id = ?').get(agentId) as
    | { id: string; max_concurrent: number | null; status: string }
    | undefined;
  const activeCount =
    (
      db
        .prepare("SELECT COUNT(*) as n FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')")
        .get(agentId) as { n: number } | undefined
    )?.n ?? 0;
  const maxConcurrent = Math.max(1, Number(agent?.max_concurrent || 3));
  const nextStatus = agent?.status === 'offline' ? 'offline' : activeCount >= maxConcurrent ? 'busy' : 'online';
  db.prepare('UPDATE agents SET active_slots = ?, status = ? WHERE id = ?').run(activeCount, nextStatus, agentId);

  io?.to(`agent:${agentId}`).emit('exec:dispatch', {
    execId: config.execId,
    test_case_id: config.test_case_id,
    script_id: config.script_id,
    scriptContent,
    steps: config.steps ?? [],
    framework: 'playwright',
    language: 'js',
    browsers: config.browsers,
    videoEnabled: config.videoEnabled,
    screenshotEnabled: config.screenshotEnabled,
    timeout: config.timeout ?? 60000,
    backendUrl: process.env.BACKEND_URL || 'http://localhost:4000',
    env: dispatchEnv,
    ...(mergedAutomationBase ? { automationBase: mergedAutomationBase } : {}),
  });
  return true;
}

/**
 * Resolves steps and scriptContent from DB for a given execution row,
 * then dispatches to the assigned agent. Safe to call even if agent is null.
 */
export function resolveAndDispatch(
  db: Database.Database,
  io: Pick<SocketServer, 'emit' | 'to'> | null | undefined,
  exec: {
    id: string;
    agent_id: string | null;
    test_case_id: string | null;
    script_id: string | null;
    video_enabled: number | boolean;
    screenshot_enabled: number | boolean;
    browsers: string;
    environment_id?: string | null;
    timeout?: number | null;
    scriptContent?: string;
    script_content?: string | null;
  },
): boolean {
  if (!exec.agent_id) return false;

  let scriptContent = exec.scriptContent || exec.script_content || '';
  let steps: unknown[] = [];

  const envVars: Record<string, string> = {};
  if (exec.environment_id) {
    const env = db.prepare('SELECT variables FROM environments WHERE id = ?').get(exec.environment_id) as
      | { variables?: string }
      | undefined;
    if (env) {
      const vars = parseJSON<EnvironmentVariableItem[]>(env.variables, []);
      for (const v of vars) {
        if (v.key) envVars[v.key] = v.value;
      }
    }
  }

  if (!scriptContent && exec.script_id) {
    const script = db.prepare('SELECT content FROM scripts WHERE id = ?').get(exec.script_id) as
      | { content?: string }
      | undefined;
    if (script) scriptContent = script.content || '';
  }
  if (exec.test_case_id) {
    const tc = db.prepare('SELECT steps, automation_base FROM test_cases WHERE id = ?').get(exec.test_case_id) as
      | { steps?: string; automation_base?: string }
      | undefined;
    if (tc) {
      steps = parseJSON<unknown[]>(tc.steps, []);
    }
  }

  const browsers = parseJSON<string[]>(exec.browsers, ['chromium']);

  return dispatchToAgent(db, io, exec.agent_id, {
    execId: exec.id,
    test_case_id: exec.test_case_id,
    script_id: exec.script_id,
    scriptContent,
    steps,
    browsers,
    videoEnabled: !!exec.video_enabled,
    screenshotEnabled: exec.screenshot_enabled !== 0,
    timeout: exec.timeout ?? 60000,
    env: envVars,
  });
}
