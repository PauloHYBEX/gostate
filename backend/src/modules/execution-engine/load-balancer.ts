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
      return b.lastHeartbeat.localeCompare(a.lastHeartbeat);
    });
    return scored[0];
  }

  // weighted_least_loaded (default): lowest activeSlots / maxConcurrent, tie-break by largest maxConcurrent then latest heartbeat
  const sorted = [...pool].sort((a, b) => {
    const loadA = a.activeSlots / a.maxConcurrent;
    const loadB = b.activeSlots / b.maxConcurrent;
    if (loadA !== loadB) return loadA - loadB;
    if (b.maxConcurrent !== a.maxConcurrent) return b.maxConcurrent - a.maxConcurrent;
    return b.lastHeartbeat.localeCompare(a.lastHeartbeat);
  });
  return sorted[0];
}
