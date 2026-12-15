import { api } from '../../lib/api';

export type Revision = { ref: string; commit: string };
export type Profile = {
  recipe: 'essence-windows-kiri-v1';
  frontend: Revision;
  backend: Revision;
  seedAlias: string | null;
};
export type ProfileResponse = {
  profile: Profile | null;
  state: 'unconfigured' | 'configured';
  blockers: string[];
  updatedAt: string | null;
  canEdit: boolean;
};
export type RunState = 'queued' | 'preparing' | 'blocked' | 'passed' | 'failed';
export type ScenarioStatus = 'passed' | 'failed' | 'skipped';
export type RunSummary = {
  id: string;
  state: RunState;
  createdAt: string;
  finishedAt: string | null;
};
type RunDetail = RunSummary & {
  profile: Profile;
  hasVideo?: boolean;
  result: {
    message: string;
    scenarios: { id: string; status: ScenarioStatus }[];
    cleanupAt: string | null;
    screenshot: string | null;
  } | null;
};
type History = { runs: RunSummary[]; nextOffset: number | null; active: boolean; canStart: boolean };

const projectRoute = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}`;
const runsRoute = (projectId: string) => projectRoute(projectId) + '/ephemeral-runs';
export const ephemeralApi = {
  profile: async (projectId: string) => (await api.get<ProfileResponse>(projectRoute(projectId) + '/ephemeral-profile')).data,
  saveProfile: async (projectId: string, data: Profile) => (await api.put<ProfileResponse>(projectRoute(projectId) + '/ephemeral-profile', data)).data,
  history: async (projectId: string, offset: number) => (await api.get<History>(runsRoute(projectId) + '/history', { params: { offset } })).data,
  run: async (projectId: string, runId: string) => (await api.get<{ run: RunDetail }>(runsRoute(projectId) + '/' + encodeURIComponent(runId))).data.run,
  live: async (projectId: string, runId: string) =>
    (await api.get<{ frame: { image: string; capturedAt: number } | null }>(runsRoute(projectId) + '/' + encodeURIComponent(runId) + '/live')).data.frame,
  video: async (projectId: string, runId: string) =>
    (await api.get<Blob>(runsRoute(projectId) + '/' + encodeURIComponent(runId) + '/video', { responseType: 'blob' })).data,
  start: async (projectId: string) => (await api.post<{ id: string; state: 'queued' }>(runsRoute(projectId))).data,
};
export const isActiveRun = (state?: RunState) => state === 'queued' || state === 'preparing';
export const executionsPath = (projectId: string) => '/executions?' + new URLSearchParams({ projectId });
export const ephemeralRunPath = (projectId: string, runId: string) =>
  `/executions/ephemeral/${encodeURIComponent(projectId)}/${encodeURIComponent(runId)}`;

export const runLabels: Record<RunState, string> = {
  queued: 'Na fila',
  preparing: 'Em andamento',
  blocked: 'Bloqueada',
  passed: 'Aprovada',
  failed: 'Falhou',
};
export const scenarioLabels: Record<ScenarioStatus, string> = {
  passed: 'Passou',
  failed: 'Falhou',
  skipped: 'Não executado',
};
