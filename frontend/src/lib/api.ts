import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_BASE || '';

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const requestUrl = String(err?.config?.url || '');
    const isAuthMe = requestUrl.includes('/api/auth/me');
    if (err?.response?.status === 401 && !isAuthMe && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export type UserRole = 'admin' | 'tester' | 'viewer';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  created_at?: string;
}

export interface ApiTokenItem {
  id: string;
  name: string;
  token_prefix: string;
  scopes?: string | string[];
  last_used_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface ExecutionBatch {
  id: string;
  project_id: string;
  test_plan_id?: string | null;
  suite_id?: string | null;
  label?: string;
  status: 'queued' | 'running' | 'completed' | 'cancelled' | string;
  trigger_source?: string;
  max_parallel?: number;
  total_items?: number;
  passed_items?: number;
  failed_items?: number;
  ci_provider?: string | null;
  ci_branch?: string | null;
  ci_commit?: string | null;
  ci_pipeline_url?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at?: string;
}

export interface QaHubSummary {
  synced?: boolean;
  sourceDetected?: boolean;
  sourcePath?: string | null;
  lastSyncedAt?: string | null;
  projectId?: string | null;
  counts?: {
    sprints: number;
    specs: number;
    runs: number;
    evidences: number;
    docs: number;
    components: number;
    approved: number;
    approved_with_remarks: number;
    rejected: number;
    inconclusive: number;
  };
  sprints?: Array<{
    name: string;
    label: string;
    total_specs: number;
    passed: number;
    remarks: number;
    failed: number;
    inconclusive: number;
    evidences_count: number;
  }>;
  [key: string]: unknown;
}

export interface EnvVariableDto {
  key: string;
  value: string;
  secret: boolean;
  has_value?: boolean;
}

export interface EnvironmentDto {
  id: string;
  project_id: string;
  name: string;
  variables: EnvVariableDto[];
  created_at?: string;
  updated_at?: string;
}

export type JsonPayload = Record<string, unknown>;

export interface TestCaseStepDto {
  type: string;
  label?: string;
  params?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ExecutionSourceMeta {
  ephemeral_name?: string | null;
  specKey?: string;
  sprint?: string;
  routineId?: string;
  [key: string]: unknown;
}

export interface ExecutionStreamMeta {
  isLive: boolean;
  frameCount: number;
  fps: number;
  lastFrameAt?: number | null;
  ephemeralName?: string | null;
}

export interface ExecutionApiMetric {
  method?: string;
  endpoint?: string;
  url?: string;
  status?: number;
  durationMs?: number;
  contractOk?: boolean;
  notes?: string;
}

export interface Execution {
  id: string;
  status: string;
  test_case_id?: string | null;
  script_id?: string | null;
  test_plan_id?: string | null;
  batch_id?: string | null;
  agent_id?: string | null;
  agent_name?: string | null;
  tc_title?: string | null;
  script_filename?: string | null;
  project_name?: string | null;
  suite_name?: string | null;
  trigger_source?: string;
  execution_mode?: 'standard' | 'ephemeral' | string;
  ephemeral_container_id?: string | null;
  ephemeral_name?: string | null;
  source_meta?: ExecutionSourceMeta | string | null;
  api_metrics?: ExecutionApiMetric[] | string;
  result?: string | Record<string, unknown> | null;
  quality_review_status?: 'pending' | 'approved' | 'approved_with_remarks' | 'rejected' | null;
  quality_review_note?: string | null;
  video_enabled?: number | boolean;
  screenshot_enabled?: number | boolean;
  browsers?: string | string[];
  duration_ms?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface ExecutionStepDto {
  id?: string;
  step_index: number;
  name: string;
  status: string;
  type?: string;
  action?: string;
  duration_ms?: number | null;
  error_message?: string | null;
  screenshot_url?: string | null;
  timestamp_ms?: number | null;
}

export interface ExecutionArtifactDto {
  id?: string;
  type: string;
  filename: string;
  url?: string;
  size_bytes?: number;
  timestamp_ms?: number;
  created_at?: string;
  __live?: boolean;
  __receivedAt?: number;
}

export interface ExecutionCommentDto {
  id: string;
  content: string;
  user_name?: string;
  step_index?: number | null;
  timestamp_ms?: number | null;
  created_at?: string;
}

export const authApi = {
  login: (email: string, password: string) =>
    api.post<{ user: AuthUser }>('/api/auth/login', { email, password }, { headers: { 'X-Auth-Mode': 'cookie' } }),
  logout: () => api.post<{ ok: boolean }>('/api/auth/logout'),
  me: () => api.get<{ user: AuthUser }>('/api/auth/me'),
};

export const usersApi = {
  list: () => api.get('/api/users'),
  create: (data: JsonPayload) => api.post('/api/users', data),
  update: (id: string, data: JsonPayload) => api.put(`/api/users/${id}`, data),
  remove: (id: string) => api.delete(`/api/users/${id}`),
};

export const projectsApi = {
  list: () => api.get('/api/projects'),
  create: (data: JsonPayload) => api.post('/api/projects', data),
  get: (id: string) => api.get(`/api/projects/${id}`),
  update: (id: string, data: JsonPayload) => api.put(`/api/projects/${id}`, data),
  remove: (id: string) => api.delete(`/api/projects/${id}`),
};

export const suitesApi = {
  list: (projectId: string) => api.get(`/api/projects/${projectId}/suites`),
  create: (projectId: string, data: { name: string; description?: string; order_index?: number }) =>
    api.post(`/api/projects/${projectId}/suites`, data),
  update: (projectId: string, suiteId: string, data: { name: string; description?: string; order_index?: number }) =>
    api.put(`/api/projects/${projectId}/suites/${suiteId}`, data),
  remove: (projectId: string, suiteId: string) =>
    api.delete(`/api/projects/${projectId}/suites/${suiteId}`),
};

export const testcasesApi = {
  list: (suiteId: string) => api.get(`/api/suites/${suiteId}/testcases`),
  create: (suiteId: string, data: JsonPayload) => api.post(`/api/suites/${suiteId}/testcases`, data),
  get: (suiteId: string, tcId: string) => api.get(`/api/suites/${suiteId}/testcases/${tcId}`),
  update: (suiteId: string, tcId: string, data: JsonPayload) =>
    api.put(`/api/suites/${suiteId}/testcases/${tcId}`, data),
  remove: (suiteId: string, tcId: string) => api.delete(`/api/suites/${suiteId}/testcases/${tcId}`),
  versions: (suiteId: string, tcId: string) =>
    api.get(`/api/suites/${suiteId}/testcases/${tcId}/versions`),
  suggestSteps: (suiteId: string, tcId: string, data: { url: string; goal?: string }) =>
    api.post(`/api/suites/${suiteId}/testcases/${tcId}/suggest-steps`, data),
  move: (suiteId: string, tcId: string, targetSuiteId: string) =>
    api.patch(`/api/suites/${suiteId}/testcases/${tcId}/move`, { target_suite_id: targetSuiteId }),
  duplicate: (suiteId: string, tcId: string, targetSuiteId?: string) =>
    api.post(
      `/api/suites/${suiteId}/testcases/${tcId}/duplicate`,
      targetSuiteId ? { target_suite_id: targetSuiteId } : {}
    ),
};

export const scriptsApi = {
  list: (projectId?: string) =>
    api.get('/api/scripts', { params: { limit: 250, ...(projectId ? { project_id: projectId } : {}) } }),
  create: (data: JsonPayload) => api.post('/api/scripts', data),
  get: (id: string) => api.get(`/api/scripts/${id}`),
  update: (id: string, data: JsonPayload) => api.put(`/api/scripts/${id}`, data),
  remove: (id: string) => api.delete(`/api/scripts/${id}`),
};

export const agentsApi = {
  list: () => api.get('/api/agents'),
  create: (data: JsonPayload) => api.post('/api/agents', data),
  provision: (data: JsonPayload) => api.post('/api/agents/provision', data),
  get: (id: string) => api.get(`/api/agents/${id}`),
  getToken: (id: string) => api.get(`/api/agents/${id}/token`),
  update: (id: string, data: JsonPayload) => api.put(`/api/agents/${id}`, data),
  patch: (id: string, data: JsonPayload) => api.patch(`/api/agents/${id}`, data),
  remove: (id: string) => api.delete(`/api/agents/${id}`),
  checkStatus: (id: string) => api.post(`/api/agents/${id}/check-status`),
};

export const executionsApi = {
  list: (params?: {
    project_id?: string;
    status?: string;
    test_case_id?: string;
    test_plan_id?: string;
    batch_id?: string;
    limit?: number;
    offset?: number;
    date_from?: string;
    date_to?: string;
  }) => api.get('/api/executions', { params }),
  create: (data: JsonPayload) => api.post('/api/executions', data),
  get: (id: string) => api.get(`/api/executions/${id}`),
  getLogs: (id: string) => api.get(`/api/executions/${id}/logs`),
  cancel: (id: string) => api.post(`/api/executions/${id}/cancel`),
  review: (
    id: string,
    data: {
      quality_review_status: 'pending' | 'approved' | 'approved_with_remarks' | 'rejected';
      quality_review_note?: string;
    }
  ) => api.patch(`/api/executions/${id}/review`, data),
  addComment: (id: string, data: { content: string; step_index?: number; timestamp_ms?: number }) =>
    api.post(`/api/executions/${id}/comments`, data),
  addIntervention: (
    id: string,
    data: {
      type: string;
      label: string;
      payload?: Record<string, unknown>;
      target_step_index?: number;
      target_timestamp_ms?: number;
    }
  ) => api.post(`/api/executions/${id}/interventions`, data),
  updateIntervention: (
    id: string,
    interventionId: string,
    data: { status: 'pending' | 'approved' | 'applied' | 'rejected' | 'cancelled' }
  ) => api.patch(`/api/executions/${id}/interventions/${interventionId}`, data),
};

export const batchesApi = {
  list: (params?: { project_id?: string; limit?: number; offset?: number }) =>
    api.get('/api/batches', { params }),
  create: (data: {
    project_id?: string;
    suite_id?: string;
    test_plan_id?: string;
    label?: string;
    max_parallel?: number;
    environment_id?: string;
    browsers?: string[];
  }) => api.post('/api/batches', data),
  get: (id: string) => api.get(`/api/batches/${id}`),
  cancel: (id: string) => api.post(`/api/batches/${id}/cancel`),
};

export const qaHubApi = {
  sync: () => api.post('/api/qa-hub/sync'),
  summary: () => api.get<QaHubSummary>('/api/qa-hub/summary'),
  specs: (params?: Record<string, string | number | boolean | undefined>) => api.get('/api/qa-hub/specs', { params }),
  spec: (id: string) => api.get(`/api/qa-hub/specs/${id}`),
  evidence: (params?: Record<string, string | number | boolean | undefined>) => api.get('/api/qa-hub/evidence', { params }),
  components: () => api.get('/api/qa-hub/components'),
  docs: () => api.get('/api/qa-hub/docs'),
};

export const cicdApi = {
  trigger: (data: JsonPayload) => api.post('/api/cicd/trigger', data),
  batches: (params?: { project_id?: string }) => api.get('/api/cicd/batches', { params }),
  batch: (batchId: string) => api.get(`/api/cicd/batches/${batchId}`),
  templates: () => api.get('/api/cicd/templates'),
};

export const statsApi = {
  get: (params?: { date_from?: string; date_to?: string; project_id?: string }) =>
    api.get('/api/stats', { params }),
};

export const dashboardApi = {
  get: () => api.get('/api/dashboard'),
};

export const auditApi = {
  list: (params?: { user_id?: string; entity?: string; action?: string; limit?: number; offset?: number }) =>
    api.get('/api/audit', { params }),
};

export const schedulesApi = {
  list: () => api.get('/api/schedules'),
  create: (data: JsonPayload) => api.post('/api/schedules', data),
  update: (id: string, data: JsonPayload) => api.patch(`/api/schedules/${id}`, data),
  remove: (id: string) => api.delete(`/api/schedules/${id}`),
};

export const integrationsApi = {
  list: (project_id?: string) =>
    api.get('/api/integrations', { params: project_id ? { project_id } : {} }),
  create: (data: JsonPayload) => api.post('/api/integrations', data),
  update: (id: string, data: JsonPayload) => api.patch(`/api/integrations/${id}`, data),
  remove: (id: string) => api.delete(`/api/integrations/${id}`),
  test: (id: string) => api.post(`/api/integrations/${id}/test`),
};

export const projectMembersApi = {
  list: (projectId: string) => api.get(`/api/projects/${projectId}/members`),
  add: (projectId: string, data: { email: string; role: string }) =>
    api.post(`/api/projects/${projectId}/members`, data),
  updateRole: (projectId: string, memberId: string, role: string) =>
    api.put(`/api/projects/${projectId}/members/${memberId}`, { role }),
  remove: (projectId: string, memberId: string) =>
    api.delete(`/api/projects/${projectId}/members/${memberId}`),
};

export const environmentsApi = {
  list: (projectId: string) => api.get<{ items: EnvironmentDto[]; total: number }>(`/api/projects/${projectId}/environments`),
  create: (projectId: string, data: { name: string; variables: EnvVariableDto[] }) =>
    api.post<{ data: EnvironmentDto }>(`/api/projects/${projectId}/environments`, data),
  update: (projectId: string, envId: string, data: { name: string; variables: EnvVariableDto[] }) =>
    api.put<{ data: EnvironmentDto }>(`/api/projects/${projectId}/environments/${envId}`, data),
  remove: (projectId: string, envId: string) =>
    api.delete(`/api/projects/${projectId}/environments/${envId}`),
};

export const apiTokensApi = {
  list: () => api.get<{ tokens: ApiTokenItem[] }>('/api/me/tokens'),
  create: (data: { name: string; expires_at?: string; scopes?: string[] }) =>
    api.post<{ token: ApiTokenItem; raw_token: string }>('/api/me/tokens', data),
  remove: (id: string) => api.delete(`/api/me/tokens/${id}`),
};

export const tokensApi = apiTokensApi;

export const testPlansApi = {
  list: (projectId: string) => api.get('/api/test-plans', { params: { project_id: projectId } }),
  get: (id: string) => api.get(`/api/test-plans/${id}`),
  create: (data: JsonPayload) => api.post('/api/test-plans', data),
  update: (id: string, data: JsonPayload) => api.put(`/api/test-plans/${id}`, data),
  remove: (id: string) => api.delete(`/api/test-plans/${id}`),
  run: (id: string, data?: JsonPayload) => api.post(`/api/test-plans/${id}/runs`, data || {}),
  retry: (id: string, data?: JsonPayload) => api.post(`/api/test-plans/${id}/runs/retry`, data || {}),
  latestRun: (id: string) => api.get(`/api/test-plans/${id}/runs/latest`),
};

export interface PulseResponse {
  agents: {
    online: number;
    busy: number;
    offline: number;
    active_slots: number;
    max_concurrent: number;
  };
  executions: {
    queued: number;
    running: number;
  };
  batches: {
    active: number;
  };
  updated_at?: string;
}

export interface SearchResultItem {
  type: 'project' | 'suite' | 'test_case' | 'qa_spec' | string;
  id: string;
  title: string;
  subtitle?: string;
  project_id?: string;
  suite_id?: string;
  url: string;
}

export interface SearchResponse {
  results: SearchResultItem[];
}

export const pulseApi = {
  get: () => api.get<PulseResponse>('/api/pulse'),
};

export const searchApi = {
  query: (q: string, projectId?: string, limit = 20) =>
    api.get<SearchResponse>('/api/search', {
      params: {
        q,
        ...(projectId ? { project_id: projectId } : {}),
        limit,
      },
    }),
};

export const containersApi = {
  runtimeStatus: () => api.get('/api/containers/runtime-status'),
  images: () => api.get('/api/containers/images'),
  buildCustomImage: (data: JsonPayload) => api.post('/api/containers/images/build-custom', data),
  list: () => api.get('/api/containers'),
  spawn: (data: JsonPayload) => api.post('/api/containers/spawn', data),
  restart: (id: string) => api.post(`/api/containers/${id}/restart`),
  stop: (id: string) => api.post(`/api/containers/${id}/stop`),
  remove: (id: string) => api.delete(`/api/containers/${id}`),
  listTemplates: () => api.get('/api/containers/templates'),
  createTemplate: (data: JsonPayload) => api.post('/api/containers/templates', data),
  deleteTemplate: (id: string) => api.delete(`/api/containers/templates/${id}`),
};

export const automationBaseApi = {
  getForExecution: (execId: string) => api.get(`/api/executions/${execId}/automation-base`),
  rerun: (execId: string, data?: JsonPayload) => api.post(`/api/executions/${execId}/rerun`, data || {}),
  getForTestCase: (tcId: string) => api.get(`/api/testcases/${tcId}/automation-base`),
  updateForTestCase: (tcId: string, data: JsonPayload) =>
    api.put(`/api/testcases/${tcId}/automation-base`, data),
};

export type SelectorStrategy =
  | 'data-testid'
  | 'role'
  | 'label'
  | 'placeholder'
  | 'id'
  | 'css';

export interface SelectorCandidate {
  selector: string;
  playwrightLocator?: string;
  strategy: SelectorStrategy;
  tag: string;
  role?: string;
  text: string;
  label: string;
  score: number;
  matchCount: number;
  boundingBox?: { x: number; y: number; width: number; height: number };
}

export interface InspectSelectorsRequest {
  url: string;
  customSelector?: string;
  targetHint?: string;
}

export interface InspectSelectorsResponse {
  source: 'agent' | 'http_fallback';
  agentName: string | null;
  url: string;
  title: string;
  selectors: SelectorCandidate[];
  customMatchCount: number | null;
}

export interface ValidateCaseRequest {
  title?: string;
  url?: string;
  browser?: string;
  steps?: TestCaseStepDto[];
  gherkin?: string;
  script?: string;
  automationBase?: Record<string, unknown>;
}

export interface ValidationCheckItem {
  id: string;
  label: string;
  passed: boolean;
  severity: 'info' | 'warning' | 'error' | string;
}

export interface ValidationIssueItem {
  id: string;
  severity: 'info' | 'warning' | 'error' | string;
  message: string;
  stepIndex?: number;
  suggestion?: string;
}

export interface ValidationAutoFix {
  id: string;
  label: string;
  patch: Record<string, unknown>;
}

export interface ValidateCaseResponse {
  valid: boolean;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F' | string;
  checks: ValidationCheckItem[];
  issues: ValidationIssueItem[];
  autoFixes: ValidationAutoFix[];
}

export type QaAiProvider = 'local-heuristic' | 'openai' | 'gemini' | 'anthropic' | 'ollama';

export interface QaAiConfig {
  enabled: boolean;
  provider: QaAiProvider;
  model: string;
  baseUrl: string;
  temperature: number;
  hasApiKey: boolean;
  maskedApiKey: string | null;
}

export interface AiValidateRequest extends ValidateCaseRequest {
  selector?: string;
}

export interface AiValidateResponse extends ValidateCaseResponse {
  providerUsed: string;
  fallbackUsed: boolean;
  summary: string;
  recommendations: string[];
}

export interface EssenceRoutine {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  defaultBaseUrl: string;
  sampleSpecsCount: number;
  stepsCount: number;
  checkpoints: string[];
  defaultSteps: TestCaseStepDto[];
  sampleSpecKeys: string[];
}

export interface FromEssenceRoutineRequest {
  routineId: string;
  projectId?: string;
  suiteId?: string;
  baseUrl?: string;
  title?: string;
  save?: boolean;
}

export interface FromEssenceRoutineResponse {
  routineId: string;
  title: string;
  type: string;
  priority: string;
  tags: string[];
  steps: TestCaseStepDto[];
  gherkin: string;
  script: string;
  automation_base: Record<string, unknown>;
  test_case?: Record<string, unknown>;
}

export const qaAuthoringApi = {
  inspectSelectors: (data: InspectSelectorsRequest) =>
    api.post<InspectSelectorsResponse>('/api/qa-authoring/inspect-selectors', data),
  validateCase: (data: ValidateCaseRequest) =>
    api.post<ValidateCaseResponse>('/api/qa-authoring/validate-case', data),
  getAiConfig: () => api.get<{ config: QaAiConfig }>('/api/qa-authoring/ai-config'),
  updateAiConfig: (data: Partial<QaAiConfig> & { apiKey?: string; ai_api_key?: string; clearApiKey?: boolean }) =>
    api.put<{ config: QaAiConfig }>('/api/qa-authoring/ai-config', data),
  testAiConfig: (data?: Partial<QaAiConfig> & { apiKey?: string; ai_api_key?: string }) =>
    api.post<{ ok: boolean; provider: string; model: string; latencyMs: number; message: string }>(
      '/api/qa-authoring/ai-config/test',
      data || {}
    ),
  aiValidate: (data: AiValidateRequest) =>
    api.post<AiValidateResponse>('/api/qa-authoring/ai-validate', data),
  getEssenceRoutines: () =>
    api.get<{ routines: EssenceRoutine[] }>('/api/qa-authoring/essence-routines'),
  fromEssenceRoutine: (data: FromEssenceRoutineRequest) =>
    api.post<FromEssenceRoutineResponse>('/api/qa-authoring/from-essence-routine', data),
};
