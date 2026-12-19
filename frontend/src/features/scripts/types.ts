import type { projectsApi, scriptsApi } from '../../lib/api';

export type ProjectItem = Awaited<ReturnType<typeof projectsApi.list>>['data']['projects'][number];
export type ScriptItem = Awaited<ReturnType<typeof scriptsApi.list>>['data']['scripts'][number];

export interface OnlineAgent {
  id: string;
  name: string;
  status?: string;
}
