import { LoadBalancingStrategy } from '../../platform/env-config';

export interface LoadBalancerCandidate {
  id: string;
  name: string;
  activeSlots: number;
  maxConcurrent: number;
  browsers: string[];
  lastHeartbeat: string;
  memoryMb?: number;
  cpuLoad?: number;
}

interface CircuitBreakerState {
  consecutiveErrors: number;
  openUntilMs: number;
}

const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 30_000;

const circuitBreakers = new Map<string, CircuitBreakerState>();
let roundRobinCursor = 0;

export function recordAgentOutcome(agentId: string | null | undefined, outcome: 'passed' | 'failed' | 'error' | 'cancelled'): void {
  if (!agentId) return;
  if (outcome === 'error') {
    const current = circuitBreakers.get(agentId) || { consecutiveErrors: 0, openUntilMs: 0 };
    const nextCount = current.consecutiveErrors + 1;
    circuitBreakers.set(agentId, {
      consecutiveErrors: nextCount,
      openUntilMs: nextCount >= CIRCUIT_THRESHOLD ? Date.now() + CIRCUIT_COOLDOWN_MS : current.openUntilMs,
    });
  } else if (outcome === 'passed' || outcome === 'failed') {
    circuitBreakers.delete(agentId);
  }
}

export function isAgentCircuitOpen(agentId: string, nowMs = Date.now()): boolean {
  const state = circuitBreakers.get(agentId);
  if (!state) return false;
  if (state.openUntilMs <= nowMs) {
    if (state.openUntilMs > 0) {
      // Half-open after cooldown expires
      circuitBreakers.set(agentId, { consecutiveErrors: 0, openUntilMs: 0 });
    }
    return false;
  }
  return true;
}

export function resetLoadBalancerState(): void {
  circuitBreakers.clear();
  roundRobinCursor = 0;
}

export function selectAgentForExecution(
  eligible: LoadBalancerCandidate[],
  strategy: LoadBalancingStrategy = 'weighted_least_loaded',
  nowMs = Date.now(),
): LoadBalancerCandidate | null {
  if (eligible.length === 0) return null;

  const healthy = eligible.filter((a) => !isAgentCircuitOpen(a.id, nowMs));
  const pool = healthy.length > 0 ? healthy : eligible;

  if (strategy === 'round_robin') {
    const sortedById = [...pool].sort((a, b) => a.id.localeCompare(b.id));
    const idx = roundRobinCursor % sortedById.length;
    roundRobinCursor = (roundRobinCursor + 1) % 1_000_000;
    return sortedById[idx];
  }

  if (strategy === 'resource_aware') {
    const scored = [...pool].sort((a, b) => {
      const slotLoadA = a.activeSlots / a.maxConcurrent;
      const slotLoadB = b.activeSlots / b.maxConcurrent;
      const cpuPenaltyA = typeof a.cpuLoad === 'number' ? Math.min(1, Math.max(0, a.cpuLoad)) * 0.35 : 0;
      const cpuPenaltyB = typeof b.cpuLoad === 'number' ? Math.min(1, Math.max(0, b.cpuLoad)) * 0.35 : 0;
      const memPenaltyA = typeof a.memoryMb === 'number' ? Math.min(1, a.memoryMb / 4096) * 0.15 : 0;
      const memPenaltyB = typeof b.memoryMb === 'number' ? Math.min(1, b.memoryMb / 4096) * 0.15 : 0;
      const scoreA = slotLoadA + cpuPenaltyA + memPenaltyA;
      const scoreB = slotLoadB + cpuPenaltyB + memPenaltyB;
      if (Math.abs(scoreA - scoreB) > 0.0001) return scoreA - scoreB;
      return a.id.localeCompare(b.id);
    });
    const topScore =
      scored[0].activeSlots / scored[0].maxConcurrent +
      (typeof scored[0].cpuLoad === 'number' ? Math.min(1, Math.max(0, scored[0].cpuLoad)) * 0.35 : 0) +
      (typeof scored[0].memoryMb === 'number' ? Math.min(1, scored[0].memoryMb / 4096) * 0.15 : 0);
    const tied = scored.filter((c) => {
      const s =
        c.activeSlots / c.maxConcurrent +
        (typeof c.cpuLoad === 'number' ? Math.min(1, Math.max(0, c.cpuLoad)) * 0.35 : 0) +
        (typeof c.memoryMb === 'number' ? Math.min(1, c.memoryMb / 4096) * 0.15 : 0);
      return Math.abs(s - topScore) < 0.0001;
    });
    if (tied.length > 1) {
      const idx = roundRobinCursor % tied.length;
      roundRobinCursor = (roundRobinCursor + 1) % 1_000_000;
      return tied[idx];
    }
    return scored[0];
  }

  // weighted_least_loaded (default): lowest activeSlots / maxConcurrent, tie-break by largest maxConcurrent,
  // then deterministic id.localeCompare + rotating roundRobinCursor across tied candidates
  const sorted = [...pool].sort((a, b) => {
    const loadA = a.activeSlots / a.maxConcurrent;
    const loadB = b.activeSlots / b.maxConcurrent;
    if (Math.abs(loadA - loadB) >= 0.0001) return loadA - loadB;
    if (b.maxConcurrent !== a.maxConcurrent) return b.maxConcurrent - a.maxConcurrent;
    return a.id.localeCompare(b.id);
  });

  const best = sorted[0];
  const bestLoad = best.activeSlots / best.maxConcurrent;
  const tied = sorted
    .filter((c) => Math.abs(c.activeSlots / c.maxConcurrent - bestLoad) < 0.0001 && c.maxConcurrent === best.maxConcurrent)
    .sort((a, b) => a.id.localeCompare(b.id));

  const idx = roundRobinCursor % tied.length;
  roundRobinCursor = (roundRobinCursor + 1) % 1_000_000;
  return tied[idx];
}
