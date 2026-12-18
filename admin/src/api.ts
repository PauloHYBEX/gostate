import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_BASE || '';

function resolveMainPortalUrl(): string {
  if (import.meta.env.VITE_MAIN_PORTAL_URL) {
    return import.meta.env.VITE_MAIN_PORTAL_URL;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:5173`;
  }
  return 'http://localhost:5173';
}

export const MAIN_PORTAL_URL = resolveMainPortalUrl();

export const ADMIN_UNAUTHORIZED_EVENT = 'gostate:admin-unauthorized';

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const status = err?.response?.status;
    const url: string = err?.config?.url || '';
    const isAuthAttempt = url.includes('/api/auth/login') || url.includes('/api/auth/me');
    if ((status === 401 || status === 403) && !isAuthAttempt && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(ADMIN_UNAUTHORIZED_EVENT));
    }
    return Promise.reject(err);
  }
);

// ── Types ────────────────────────────────────────────────────────────────────

export type UserRole = 'admin' | 'tester' | 'viewer';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean | number;
  created_at?: string;
}

export type HostType = 'kiri' | 'docker' | 'vps' | 'node';

export interface AgentCapabilities {
  browsers?: string[];
  frameworks?: string[];
  os?: string;
  max_concurrent?: number;
  [key: string]: unknown;
}

export interface AgentSystemMetrics {
  memoryMb?: number;
  cpuLoad?: number;
  platform?: string;
  queuedCount?: number;
  ephemeral?: boolean;
  [key: string]: unknown;
}

export interface AgentRecord {
  id: string;
  name: string;
  status: 'online' | 'busy' | 'offline';
  host_type: HostType | string;
  max_concurrent: number;
  active_slots: number;
  draining: boolean;
  capabilities: AgentCapabilities;
  system_metrics: AgentSystemMetrics;
  deploy_config?: Record<string, unknown>;
  last_heartbeat: string | null;
  created_at?: string;
}

export interface ProvisionAgentPayload {
  name: string;
  host_type: HostType;
  max_concurrent: number;
  browsers: string[];
  backend_url?: string;
}

export interface ProvisionCommands {
  kiri_powershell: string;
  docker_bash: string;
  docker_powershell: string;
  docker_compose: string;
  vps_bash: string;
  vps_systemd: string;
  node_bash: string;
  node_powershell: string;
}

export interface ProvisionAgentResponse {
  agent: AgentRecord;
  token: string;
  commands: ProvisionCommands;
}

export interface PatchAgentPayload {
  name?: string;
  max_concurrent?: number;
  draining?: boolean;
  host_type?: HostType;
  browsers?: string[];
}

export type LoadBalancingStrategy = 'weighted_least_loaded' | 'round_robin' | 'resource_aware';

export type AiProvider = 'local-heuristic' | 'openai' | 'gemini' | 'anthropic' | 'ollama';

export interface AiValidationConfig {
  enabled: boolean;
  provider: AiProvider;
  model: string;
  baseUrl: string;
  temperature: number;
  hasApiKey: boolean;
  maskedApiKey: string | null;
}

export interface AiConfigUpdatePayload {
  enabled?: boolean;
  provider?: AiProvider;
  model?: string;
  baseUrl?: string;
  temperature?: number;
  apiKey?: string;
  clearApiKey?: boolean;
}

export interface AiConfigTestResult {
  ok: boolean;
  provider: AiProvider;
  model: string;
  latencyMs: number;
  message: string;
}

export interface AdminSettings {
  max_global_parallel: number;
  artifact_retention_days: number;
  default_timeout_ms: number;
  qa_workspace_path: string;
  auto_sync_qa: boolean;
  load_balancing_strategy: LoadBalancingStrategy;
}

export interface AuditLogEntry {
  id: string;
  user_id?: string | null;
  user_name?: string | null;
  user_email?: string | null;
  action: string;
  entity: string;
  entity_id?: string | null;
  detail?: string | null;
  ip?: string | null;
  created_at: string;
}

export interface EphemeralRunRecord {
  id: string;
  container_docker_id: string | null;
  name: string;
  template_id: string | null;
  execution_id: string | null;
  image_tag: string;
  status: string;
  host_info?: Record<string, unknown> | null;
  started_at: string;
  ttl_expires_at: string | null;
  destroyed_at: string | null;
  destroy_reason: string | null;
}

export interface AdminOverview {
  users: {
    total: number;
    active: number;
    admins: number;
  };
  agents: {
    total: number;
    online: number;
    busy: number;
    offline: number;
    draining: number;
    active_slots: number;
    max_concurrent: number;
  };
  executions: {
    total: number;
    queued: number;
    running: number;
    passed: number;
    failed: number;
    error: number;
    cancelled: number;
  };
  batches: {
    total: number;
    queued: number;
    running: number;
    completed: number;
  };
  storage: {
    db_size_bytes: number;
    artifacts_size_bytes: number;
    artifacts_count: number;
  };
  settings: AdminSettings;
  qa_hub: {
    synced: boolean;
    source_detected: boolean;
    source_path: string | null;
    sprints: number;
    specs: number;
    runs: number;
    evidences: number;
    last_synced_at: string | null;
  };
  runtime?: {
    available: boolean;
    socket_path?: string;
    managed_containers: number;
    active_ephemeral: number;
    total_ephemeral_runs: number;
  };
  cache?: {
    hits: number;
    misses: number;
    keys: number;
    hit_rate: number;
  };
  rate_limits?: {
    auth_max_15m: number;
    heavy_mutation_max_1m: number;
    read_max_1m: number;
    blocked_total: number;
  };
  ai_config?: AiValidationConfig;
  ephemeral_runs?: EphemeralRunRecord[];
  recent_audit: AuditLogEntry[];
}

export interface QaHubSyncResult {
  ok: boolean;
  projectId: string;
  sourcePath: string;
  sprints: number;
  specs: number;
  runs: number;
  evidences: number;
  docs: number;
  components: number;
  syncedAt: string;
}

export interface ArtifactItem {
  id: string;
  execution_id: string;
  type: string;
  filename: string;
  size_bytes: number;
  url: string;
  created_at: string;
}

export type TokenScope = 'ci:trigger' | 'read:reports' | 'admin:fleet';

export interface ApiTokenRecord {
  id: string;
  name: string;
  token_prefix: string;
  scopes?: TokenScope[] | string;
  last_used_at?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export interface ContainerRuntimeStatus {
  available: boolean;
  socketPath?: string;
  engineVersion?: string;
  network?: string;
  managedCount: number;
  activeEphemeralCount: number;
  allowlistedBaseImages: string[];
  error?: string;
}

export interface ContainerImageInfo {
  id: string;
  tags: string[];
  sizeBytes: number;
  created: string | number;
}

export interface ManagedContainerInfo {
  id: string;
  dockerId: string;
  name: string;
  image: string;
  state: string;
  status: string;
  created: string | number;
  ports?: Array<{ privatePort: number; publicPort?: number; type: string }>;
  labels?: Record<string, string>;
  managed: boolean;
  ephemeral: boolean;
  execId?: string;
}

export interface EphemeralTemplate {
  id: string;
  name: string;
  description?: string | null;
  engine?: string;
  base_image: string;
  git_ref?: string | null;
  npm_packages: string[];
  env: Record<string, string>;
  memory_mb: number;
  nano_cpus?: number;
  ttl_seconds: number;
  created_at: string;
  updated_at?: string;
}

// ── API Clients ──────────────────────────────────────────────────────────────

export async function loginAdmin(
  email: string,
  password: string
): Promise<{ user: AdminUser; token?: string }> {
  const res = await api.post<{ token?: string; user: AdminUser }>(
    '/api/auth/login',
    { email, password },
    { headers: { 'X-Auth-Mode': 'cookie' } }
  );
  return res.data;
}

export async function logoutAdmin(): Promise<void> {
  await api.post<{ ok: boolean }>('/api/auth/logout');
}

export async function fetchAdminMe(): Promise<AdminUser> {
  const res = await api.get<{ user: AdminUser }>('/api/auth/me');
  return res.data.user;
}

export const authApi = {
  login: (email: string, password: string) =>
    api.post<{ token?: string; user: AdminUser }>(
      '/api/auth/login',
      { email, password },
      { headers: { 'X-Auth-Mode': 'cookie' } }
    ),
  logout: () => api.post<{ ok: boolean }>('/api/auth/logout'),
  me: () => api.get<{ user: AdminUser }>('/api/auth/me'),
};

export const adminApi = {
  getOverview: () => api.get<AdminOverview>('/api/admin/overview'),
  getSettings: () => api.get<{ settings: AdminSettings }>('/api/admin/settings'),
  updateSettings: (data: Partial<AdminSettings>) =>
    api.put<{ settings: AdminSettings }>('/api/admin/settings', data),
  listArtifacts: (params?: { type?: string; from?: string; to?: string; limit?: number; offset?: number }) =>
    api.get<{ artifacts: ArtifactItem[]; total: number; total_size_bytes: number }>('/api/admin/artifacts', { params }),
  cleanupArtifacts: (data: { from?: string; to?: string }) =>
    api.delete<{ deleted_records: number; deleted_files: number }>('/api/admin/artifacts', { data }),
};

export const qaHubApi = {
  sync: (workspacePath?: string) =>
    api.post<QaHubSyncResult>('/api/qa-hub/sync', {
      import_results: false,
      import_evidences: false,
      sync_scripts_and_plans: true,
      ...(workspacePath ? { workspace_path: workspacePath } : {}),
    }),
};

export const qaAuthoringApi = {
  getAiConfig: () => api.get<{ config: AiValidationConfig }>('/api/qa-authoring/ai-config'),
  updateAiConfig: (data: AiConfigUpdatePayload) =>
    api.put<{ config: AiValidationConfig }>('/api/qa-authoring/ai-config', data),
  testAiConfig: (data?: Partial<AiConfigUpdatePayload>) =>
    api.post<AiConfigTestResult>('/api/qa-authoring/ai-config/test', data || {}),
};

export const agentsApi = {
  list: () => api.get<{ agents: AgentRecord[] }>('/api/agents'),
  get: (id: string) => api.get<{ agent: AgentRecord }>(`/api/agents/${id}`),
  provision: (data: ProvisionAgentPayload) =>
    api.post<ProvisionAgentResponse>('/api/agents/provision', data),
  patch: (id: string, data: PatchAgentPayload) =>
    api.patch<{ agent: AgentRecord }>(`/api/agents/${id}`, data),
  regenerateToken: (id: string) =>
    api.post<{ agent_id: string; agent_name: string; token: string; token_prefix: string }>(
      `/api/agents/${id}/regenerate-token`
    ),
  remove: (id: string) => api.delete(`/api/agents/${id}`),
  checkStatus: (id: string) =>
    api.post<{ status: string; changed: boolean; message?: string }>(`/api/agents/${id}/check-status`),
};

export const containersApi = {
  getRuntimeStatus: () => api.get<ContainerRuntimeStatus>('/api/containers/runtime-status'),
  listImages: () => api.get<{ available: boolean; images: ContainerImageInfo[] }>('/api/containers/images'),
  buildCustomImage: (data: {
    base_image: string;
    tag: string;
    npm_packages?: string[];
    env?: Record<string, string>;
    labels?: Record<string, string>;
  }) => api.post<{ ok: boolean; imageTag: string; logs: string[] }>('/api/containers/images/build-custom', data),
  list: () =>
    api.get<{ available: boolean; containers: ManagedContainerInfo[]; ephemeral_runs: EphemeralRunRecord[] }>(
      '/api/containers'
    ),
  spawn: (data: {
    name?: string;
    template_id?: string;
    image?: string;
    memory_mb?: number;
    nano_cpus?: number;
    ttl_seconds?: number;
    env?: Record<string, string>;
  }) => api.post<{ container: ManagedContainerInfo }>('/api/containers/spawn', data),
  restart: (id: string) => api.post<{ ok: boolean; id: string }>(`/api/containers/${id}/restart`),
  stop: (id: string) => api.post<{ ok: boolean; id: string }>(`/api/containers/${id}/stop`),
  remove: (id: string) => api.delete<{ ok: boolean; id: string }>(`/api/containers/${id}`),
  listTemplates: () => api.get<{ templates: EphemeralTemplate[] }>('/api/containers/templates'),
  createTemplate: (data: {
    name: string;
    description?: string;
    base_image: string;
    npm_packages?: string[];
    env?: Record<string, string>;
    memory_mb?: number;
    ttl_seconds?: number;
  }) => api.post<{ template: EphemeralTemplate }>('/api/containers/templates', data),
  deleteTemplate: (id: string) => api.delete<{ ok: boolean }>(`/api/containers/templates/${id}`),
};

export const usersApi = {
  list: () => api.get<{ users: AdminUser[] }>('/api/users'),
  create: (data: { name: string; email: string; password: string; role: UserRole }) =>
    api.post<{ user: AdminUser }>('/api/users', data),
  update: (
    id: string,
    data: Partial<{ name: string; email: string; password: string; role: UserRole; active: boolean }>
  ) => api.put<{ user: AdminUser }>(`/api/users/${id}`, data),
  remove: (id: string) => api.delete(`/api/users/${id}`),
};

export const healthApi = {
  get: () => api.get<{ status: string; uptime?: number; version?: string }>('/api/health'),
};

export const apiTokensApi = {
  listMine: () => api.get<{ tokens: ApiTokenRecord[] }>('/api/me/tokens'),
  create: (data: { name: string; scopes?: TokenScope[]; expires_at?: string }) =>
    api.post<{ token: ApiTokenRecord; raw_token: string }>('/api/me/tokens', data),
  remove: (id: string) => api.delete(`/api/me/tokens/${id}`),
};

export const auditApi = {
  list: (params?: { entity?: string; action?: string; user_id?: string; limit?: number; offset?: number }) =>
    api.get<{ logs: AuditLogEntry[]; total: number }>('/api/audit', { params }),
};

export default api;
