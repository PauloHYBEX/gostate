export interface InspectSelectorCandidate {
  selector: string;
  playwrightLocator?: string;
  strategy: 'data-testid' | 'role' | 'label' | 'placeholder' | 'id' | 'css';
  tag: string;
  role?: string;
  text: string;
  label: string;
  score: number;
  matchCount: number;
  boundingBox?: { x: number; y: number; width: number; height: number } | null;
}

export interface InspectRpcPayload {
  requestId?: string;
  ok?: boolean;
  url?: string;
  title?: string;
  selectors?: InspectSelectorCandidate[];
  customMatchCount?: number | null;
  error?: string;
}

export interface PendingInspectRpc {
  agentId: string;
  resolve: (value: InspectRpcPayload | null) => void;
  timer: NodeJS.Timeout;
}

export const pendingInspectRpcs = new Map<string, PendingInspectRpc>();

export function registerInspectRpc(
  requestId: string,
  agentId: string,
  timeoutMs = 12000,
): Promise<InspectRpcPayload | null> {
  return new Promise<InspectRpcPayload | null>((resolve) => {
    const timer = setTimeout(() => {
      pendingInspectRpcs.delete(requestId);
      resolve(null);
    }, timeoutMs);
    pendingInspectRpcs.set(requestId, { agentId, resolve, timer });
  });
}

export function resolveInspectUrlResult(payload: InspectRpcPayload, fromAgentId?: string): boolean {
  if (!payload?.requestId) return false;
  const pending = pendingInspectRpcs.get(payload.requestId);
  if (!pending) return false;
  if (fromAgentId && pending.agentId !== fromAgentId) {
    return false;
  }
  clearTimeout(pending.timer);
  pendingInspectRpcs.delete(payload.requestId);
  pending.resolve(payload);
  return true;
}
