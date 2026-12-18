export interface ExecConfig {
  execId: string;
  test_case_id?: string;
  script_id?: string;
  scriptContent?: string;
  scriptFilename?: string;
  steps?: unknown[];
  framework: string;
  language: string;
  browsers: string[];
  videoEnabled: boolean;
  screenshotEnabled?: boolean;
  timeout: number;
  backendUrl: string;
  env?: Record<string, string>;
  automationBase?: Record<string, unknown> | string;
  automation_base?: Record<string, unknown> | string;
}

export interface SemaphoreStats {
  activeSlots: number;
  maxConcurrent: number;
  queuedCount: number;
}

export type ExecutionTask = (config: ExecConfig) => Promise<unknown>;

/**
 * Dynamic concurrency semaphore for Playwright test executions.
 * Supports live maxConcurrent updates without restarting the agent process.
 */
export class ExecutionSemaphore {
  private activeSlots = 0;
  private maxConcurrent: number;
  private readonly pendingQueue: ExecConfig[] = [];
  private readonly inflightExecs = new Set<string>();
  private readonly runFn: ExecutionTask;

  constructor(initialMaxConcurrent: number, runFn: ExecutionTask) {
    this.maxConcurrent = normalizeConcurrency(initialMaxConcurrent, 3);
    this.runFn = runFn;
  }

  getMaxConcurrent(): number {
    return this.maxConcurrent;
  }

  getStats(): SemaphoreStats {
    return {
      activeSlots: this.activeSlots,
      maxConcurrent: this.maxConcurrent,
      queuedCount: this.pendingQueue.length,
    };
  }

  /**
   * Updates maxConcurrent at runtime and drains queued items if capacity increased.
   */
  setMaxConcurrent(next: number): { previous: number; current: number; changed: boolean } {
    const previous = this.maxConcurrent;
    const normalized = normalizeConcurrency(next, previous);
    this.maxConcurrent = normalized;
    if (normalized !== previous) {
      console.log(`[Agent] Concorrência atualizada dinamicamente: ${previous} → ${normalized} (ativos: ${this.activeSlots}, fila: ${this.pendingQueue.length})`);
      this.drain();
    }
    return { previous, current: normalized, changed: normalized !== previous };
  }

  dispatch(config: ExecConfig): void {
    if (this.inflightExecs.has(config.execId)) {
      console.log(`[Agent] Ignorando dispatch duplicado para ${config.execId}`);
      return;
    }
    this.inflightExecs.add(config.execId);

    if (this.activeSlots < this.maxConcurrent) {
      this.startExecution(config);
    } else {
      this.pendingQueue.push(config);
      console.log(`[Agent] Fila: ${config.execId} aguardando (${this.pendingQueue.length} na fila, ${this.activeSlots}/${this.maxConcurrent} ativos)`);
    }
  }

  cancelQueued(execId: string): boolean {
    const idx = this.pendingQueue.findIndex(c => c.execId === execId);
    if (idx < 0) return false;
    this.pendingQueue.splice(idx, 1);
    this.inflightExecs.delete(execId);
    console.log(`[Agent] Execução removida da fila: ${execId}`);
    return true;
  }

  private startExecution(config: ExecConfig): void {
    this.activeSlots++;
    console.log(`[Agent] Slot adquirido para ${config.execId} (${this.activeSlots}/${this.maxConcurrent} ativos)`);
    this.runFn(config).finally(() => {
      this.inflightExecs.delete(config.execId);
      this.activeSlots = Math.max(0, this.activeSlots - 1);
      this.drain();
    });
  }

  private drain(): void {
    while (this.activeSlots < this.maxConcurrent && this.pendingQueue.length > 0) {
      const next = this.pendingQueue.shift();
      if (!next) break;
      console.log(`[Agent] Fila: despachando ${next.execId} (${this.pendingQueue.length} restantes na fila)`);
      this.startExecution(next);
    }
    if (this.pendingQueue.length === 0) {
      console.log(`[Agent] Capacidade em uso: ${this.activeSlots}/${this.maxConcurrent} ativos`);
    }
  }
}

function normalizeConcurrency(value: number, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.max(1, Math.min(50, Math.floor(parsed)));
}
