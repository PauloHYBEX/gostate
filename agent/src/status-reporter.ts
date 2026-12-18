import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { Socket } from 'socket.io-client';
import { ApiMetric, collectApiMetrics } from './artifacts';
import { assertSafeExecId, formatSafeError } from './env-sanitizer';

export interface PlaywrightJsonError {
  message?: string;
  value?: string;
}

export interface PlaywrightJsonAttachment {
  name?: string;
  contentType?: string;
  path?: string;
  body?: string;
}

export interface PlaywrightJsonStep {
  title?: string;
  category?: string;
  duration?: number;
  startTime?: string;
  error?: PlaywrightJsonError;
  steps?: PlaywrightJsonStep[];
}

export interface PlaywrightJsonTestResult {
  error?: PlaywrightJsonError;
  errors?: PlaywrightJsonError[];
  steps?: PlaywrightJsonStep[];
  attachments?: PlaywrightJsonAttachment[];
}

export interface PlaywrightJsonTest {
  results?: PlaywrightJsonTestResult[];
}

export interface PlaywrightJsonSpec {
  title?: string;
  tests?: PlaywrightJsonTest[];
}

export interface PlaywrightJsonSuite {
  specs?: PlaywrightJsonSpec[];
}

export interface PlaywrightResultsJson {
  errors?: PlaywrightJsonError[];
  suites?: PlaywrightJsonSuite[];
}

export interface PlaywrightStepResult {
  step_index: number;
  name: string;
  type: string;
  status: 'passed' | 'failed';
  duration_ms: number | null;
  error_message: string | null;
  timestamp_ms: number | null;
}

export function stripAnsi(input: string): string {
  return input.replace(/\x1B\[[0-9;]*[mGKHFABCDsuJnhliM]|\x1B\([A-Z]|\x1B=/g, '');
}

function isUserStep(step: PlaywrightJsonStep): boolean {
  if (!step || !step.title) return false;
  const cat = step.category || '';
  const title = step.title || '';
  if (cat === 'test.step' || cat === 'expect') return true;
  if (title.startsWith('page.') || title.startsWith('locator.') || title.startsWith('expect(')) return true;
  const skipPrefixes = [
    'Before Hooks',
    'After Hooks',
    'fixture:',
    'Worker Cleanup',
    'browserType.',
    'browser.',
    'context.',
    'tracing.',
  ];
  if (skipPrefixes.some((p) => title.startsWith(p))) return false;
  return cat === 'action' || cat === 'navigation';
}

export function parsePlaywrightResults(json: PlaywrightResultsJson | null | undefined): PlaywrightStepResult[] {
  const steps: PlaywrightStepResult[] = [];
  let idx = 0;

  const visitStep = (step: PlaywrightJsonStep) => {
    if (!step) return;
    const nested = Array.isArray(step.steps) ? step.steps : [];
    if (isUserStep(step)) {
      steps.push({
        step_index: idx++,
        name: step.title || '',
        type: step.category || 'action',
        status: step.error ? 'failed' : 'passed',
        duration_ms: typeof step.duration === 'number' ? step.duration : null,
        error_message: step.error?.message || null,
        timestamp_ms: step.startTime ? new Date(step.startTime).getTime() : null,
      });
      nested.forEach(visitStep);
    } else {
      nested.forEach(visitStep);
    }
  };

  for (const suite of json?.suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        for (const result of test.results || []) {
          for (const step of result.steps || []) visitStep(step);
        }
      }
    }
  }
  return steps;
}

export function extractPlaywrightFailureSummary(json: PlaywrightResultsJson | null | undefined): string {
  if (!json || typeof json !== 'object') return '';
  const lines: string[] = [];

  for (const err of json.errors || []) {
    const msg = stripAnsi(String(err?.message || err?.value || '')).trim();
    if (msg) lines.push(msg);
  }

  for (const suite of json.suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        for (const result of test.results || []) {
          for (const err of result.errors || []) {
            const msg = stripAnsi(String(err?.message || '')).trim();
            if (msg) lines.push(`[${spec.title || 'Test'}] ${msg}`);
          }
          if (result.error?.message) {
            const msg = stripAnsi(String(result.error.message)).trim();
            if (msg) lines.push(`[${spec.title || 'Test'}] ${msg}`);
          }
        }
      }
    }
  }

  return Array.from(new Set(lines)).join('\n');
}

export function readExecutionSummary(
  workDir: string,
  exitCode: number,
  initialLogs: string
): { logs: string; stepResults: PlaywrightStepResult[]; apiMetrics: ApiMetric[] } {
  let logs = initialLogs;
  let stepResults: PlaywrightStepResult[] = [];
  let resultsJson: PlaywrightResultsJson | null = null;
  const resultsFile = path.join(workDir, 'results.json');

  if (fs.existsSync(resultsFile)) {
    try {
      resultsJson = JSON.parse(fs.readFileSync(resultsFile, 'utf-8')) as PlaywrightResultsJson;
      stepResults = parsePlaywrightResults(resultsJson);
    } catch (err: unknown) {
      console.warn(`[Agent] Falha ao ler results.json: ${formatSafeError(err)}`);
    }
  }

  if (exitCode !== 0) {
    const failureSummary = extractPlaywrightFailureSummary(resultsJson);
    if (failureSummary && !logs.includes(failureSummary)) {
      logs = logs ? `${logs.trimEnd()}\n\n${failureSummary}\n` : `${failureSummary}\n`;
    } else if (!logs.trim()) {
      logs = `[goState Agent] Processo Playwright encerrou com código ${exitCode} sem saída de console.\n`;
    }
  }

  const apiMetrics = collectApiMetrics(workDir, resultsJson);
  return { logs, stepResults, apiMetrics };
}

export function createEventsFlusher(eventsFile: string, execId: string, getSocket: () => Socket | null): () => void {
  let offset = 0;
  return () => {
    try {
      if (!fs.existsSync(eventsFile)) return;
      const content = fs.readFileSync(eventsFile, 'utf-8');
      if (content.length <= offset) return;
      const lines = content.slice(offset).split('\n').filter(Boolean);
      offset = content.length;
      for (const line of lines) {
        try {
          const evt = JSON.parse(line) as Record<string, unknown>;
          getSocket()?.emit('exec:step', { execId, ...evt });
        } catch (parseErr: unknown) {
          console.warn(`[Agent] Evento JSONL inválido ignorado: ${formatSafeError(parseErr)}`);
        }
      }
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn(`[Agent] Falha ao ler events.jsonl: ${formatSafeError(err)}`);
      }
    }
  };
}

export async function patchStatus(
  apiBase: string,
  agentToken: string,
  socket: Socket | null,
  execId: string,
  status: string,
  logs = '',
  duration_ms = 0,
  steps: PlaywrightStepResult[] = [],
  apiMetrics: ApiMetric[] = []
): Promise<void> {
  const safeExecId = assertSafeExecId(execId);
  const payload = { status, logs, duration_ms, steps, api_metrics: apiMetrics };
  try {
    await axios.patch(`${apiBase}/api/executions/${safeExecId}/status`, payload, {
      headers: { 'X-Agent-Token': agentToken },
      timeout: 10000,
    });
  } catch (err: unknown) {
    console.error(`[Agent] Falha ao atualizar status via HTTP: ${formatSafeError(err)}`);
    try {
      if (socket?.connected) {
        socket.emit('exec:status', { execId: safeExecId, ...payload });
        console.log(`[Agent] Status emitido via socket como fallback: ${safeExecId} → ${status}`);
      }
    } catch (sockErr: unknown) {
      console.error(`[Agent] Fallback socket também falhou: ${formatSafeError(sockErr)}`);
    }
  }
}
