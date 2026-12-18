import { api } from '../../lib/api';

export interface CicdBatch {
  id: string;
  project_id: string;
  project_name?: string;
  test_plan_id?: string | null;
  suite_id?: string | null;
  label?: string | null;
  status: 'queued' | 'running' | 'completed' | 'cancelled';
  trigger_source?: string;
  max_parallel: number;
  ci_provider?: string | null;
  ci_branch?: string | null;
  ci_commit?: string | null;
  ci_pipeline_url?: string | null;
  total_items: number;
  passed_items: number;
  failed_items: number;
  started_at?: string | null;
  finished_at?: string | null;
  created_at: string;
}

export const cicdApi = {
  listProjects: () => api.get<{ projects: { id: string; name: string }[] }>('/api/projects'),
  listSuites: (projectId: string) => api.get<{ suites: { id: string; name: string }[] }>(`/api/projects/${encodeURIComponent(projectId)}/suites`),
  listTestPlans: (projectId: string) => api.get<{ items: { id: string; name: string }[] }>('/api/test-plans', { params: { project_id: projectId } }),
  listEnvironments: (projectId: string) => api.get<{ items: { id: string; name: string }[] }>(`/api/projects/${encodeURIComponent(projectId)}/environments`),
  listTokens: () => api.get<{ tokens: { id: string; name: string; token_prefix: string; scopes?: string[] }[] }>('/api/me/tokens'),
  createToken: (name: string) =>
    api.post<{ token: { id: string; name: string; token_prefix: string }; raw_token: string }>('/api/me/tokens', {
      name,
      scopes: ['ci:trigger', 'read:reports'],
    }),
  getTemplates: () => api.get<{ templates: Record<string, string> }>('/api/cicd/templates'),
  listBatches: () => api.get<{ batches: CicdBatch[]; total: number }>('/api/cicd/batches'),
  trigger: (payload: {
    project_id: string;
    test_plan_id?: string;
    suite_id?: string;
    environment_id?: string;
    max_parallel: number;
    ci_provider: string;
    ci_branch?: string;
    label?: string;
  }) => api.post<{ batchId: string; status: string; totalItems: number; statusUrl: string; junitUrl: string; portalUrl: string; batch: CicdBatch }>('/api/cicd/trigger', payload),
  downloadJunitXml: (batchId: string) =>
    api.get<string>(`/api/cicd/batches/${encodeURIComponent(batchId)}/junit.xml`, { responseType: 'text' as const }),
};
