import { api } from '../../lib/api';

export interface QaSyncResult {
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

export interface QaSprintSummary {
  name: string;
  label: string;
  total_specs: number;
  passed: number;
  remarks: number;
  failed: number;
  inconclusive: number;
  evidences_count: number;
}

export interface QaHubSummary {
  synced: boolean;
  sourceDetected: boolean;
  sourcePath: string | null;
  lastSyncedAt: string | null;
  projectId: string | null;
  counts: {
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
  sprints: QaSprintSummary[];
}

export interface QaSpecSummary {
  id: string;
  spec_key: string;
  sprint: string;
  title: string;
  source_path: string;
  suite_id?: string | null;
  test_case_id?: string | null;
  latest_execution_id?: string | null;
  latest_status?: string | null;
  quality_review_status?: string | null;
  front_branch?: string | null;
  back_branch?: string | null;
  duration_ms?: number | null;
  steps_count: number;
  evidences_count: number;
  bug_evidences_count: number;
  api_metrics_count: number;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface QaStepItem {
  name: string;
  status: string;
  details?: string;
  durationMs?: number | null;
}

export interface QaApiMetricItem {
  method: string;
  endpoint?: string;
  url?: string;
  status?: number;
  durationMs?: number | null;
  contractOk?: boolean;
  notes?: string;
}

export interface QaEvidenceItem {
  id: string;
  label: string;
  fileName: string;
  relativePath: string;
  sprint: string;
  specId?: string;
  specTitle?: string;
  isBug: boolean;
  type: 'screenshot' | 'bug' | 'video' | 'report' | string;
  mimeType?: string;
  mediaUrl: string;
}

export interface QaDocItem {
  id: string;
  category: string;
  sprint?: string | null;
  relativePath: string;
  title: string;
  sizeBytes?: number;
  content: string;
}

export interface QaSpecDetail {
  spec: QaSpecSummary;
  executionId: string | null;
  testCaseId: string | null;
  suiteId?: string | null;
  runs: Record<string, unknown>[];
  steps: QaStepItem[];
  apiMetrics: QaApiMetricItem[];
  evidence: QaEvidenceItem[];
  designDoc?: QaDocItem | string | null;
  sprintDoc?: QaDocItem | string | null;
  sourceCode?: string | null;
}

export const qaHubApi = {
  sync: (workspacePath?: string) =>
    api.post<QaSyncResult>('/api/qa-hub/sync', {
      import_results: false,
      import_evidences: false,
      sync_scripts_and_plans: true,
      ...(workspacePath ? { workspace_path: workspacePath } : {}),
    }),
  summary: () => api.get<QaHubSummary>('/api/qa-hub/summary'),
  listSpecs: (params?: { sprint?: string; status?: string; search?: string; page?: number; limit?: number }) =>
    api.get<{ specs: QaSpecSummary[]; total: number; page: number; limit: number }>('/api/qa-hub/specs', { params }),
  getSpec: (id: string) => api.get<QaSpecDetail>(`/api/qa-hub/specs/${encodeURIComponent(id)}`),
  listEvidence: (params?: { sprint?: string; spec_id?: string; search?: string; type?: string; page?: number; limit?: number }) =>
    api.get<{ evidence: QaEvidenceItem[]; total: number; page: number; limit: number }>('/api/qa-hub/evidence', { params }),
  listComponents: () => api.get<{ components: Record<string, unknown>[] }>('/api/qa-hub/components'),
  listDocs: (params?: { category?: string; sprint?: string; search?: string }) =>
    api.get<{ docs: QaDocItem[] }>('/api/qa-hub/docs', { params }),
};
