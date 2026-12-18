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

export interface RecentExecutionArtifact {
  id: string;
  execution_id: string;
  type: string;
  filename: string;
  url: string;
  size_bytes?: number;
  created_at?: string;
  tc_title?: string | null;
  script_filename?: string | null;
  project_id?: string | null;
  project_name?: string | null;
  sprint?: string | null;
  execution_status?: string | null;
  execution_mode?: string | null;
  ephemeral_name?: string | null;
  execution_created_at?: string | null;
}

export const evidenceApi = {
  getQaSummary: () => api.get<QaHubSummary>('/api/qa-hub/summary'),
  listQaEvidence: (params?: { sprint?: string; search?: string; type?: string; page?: number; limit?: number }) =>
    api.get<{ evidence: QaEvidenceItem[]; total: number; page: number; limit: number }>('/api/qa-hub/evidence', { params }),
  listProjects: () => api.get<{ projects: { id: string; name: string }[] }>('/api/projects'),
  listRecentArtifacts: (params?: { project_id?: string; limit?: number }) =>
    api.get<{ artifacts: RecentExecutionArtifact[] }>('/api/executions/artifacts/recent', { params }),
};
