import { api } from '../../lib/api';
import type { QaEvidenceItem, QaHubSummary } from '../qa-hub/api';

export interface UnifiedEvidenceItem {
  id: string;
  source: 'qa-archive' | 'live-execution';
  type: 'screenshot' | 'bug' | 'video' | 'report';
  label: string;
  fileName: string;
  url: string;
  sprint?: string;
  projectId?: string;
  projectName?: string;
  executionId?: string;
  specId?: string;
  isBug: boolean;
  isEphemeral?: boolean;
  ephemeralName?: string | null;
  createdAt?: string;
}

export const evidenceApi = {
  getQaSummary: () => api.get<QaHubSummary>('/api/qa-hub/summary'),
  listQaEvidence: (params?: { sprint?: string; search?: string; type?: string; page?: number; limit?: number }) =>
    api.get<{ evidence: QaEvidenceItem[]; total: number; page: number; limit: number }>('/api/qa-hub/evidence', { params }),
  listProjects: () => api.get<{ projects: { id: string; name: string }[] }>('/api/projects'),
  listRecentExecutions: (params?: { project_id?: string; limit?: number }) =>
    api.get<{ executions: any[] }>('/api/executions', { params }),
  getExecutionDetail: (execId: string) =>
    api.get<{ execution: any; artifacts: any[] }>(`/api/executions/${encodeURIComponent(execId)}`),
};
