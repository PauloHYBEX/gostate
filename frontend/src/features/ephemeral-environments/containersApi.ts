import { api } from '../../lib/api';

export interface RuntimeStatus {
  available: boolean;
  socketPath?: string;
  engineVersion?: string;
  version?: string;
  network?: string;
  managedCount?: number;
  activeEphemeralCount?: number;
  allowlistedBaseImages?: string[];
  error?: string;
}

export interface DockerImageItem {
  id: string;
  tags: string[];
  sizeBytes?: number;
  created?: string | number;
}

export interface ManagedContainerItem {
  id: string;
  dockerId?: string;
  name: string;
  image: string;
  status: string;
  state: string;
  managed?: boolean;
  ephemeral?: boolean;
  execId?: string | null;
  created?: string | number;
  ports?: string[];
  labels?: Record<string, string>;
}

export interface EphemeralTemplateItem {
  id: string;
  name: string;
  description?: string;
  engine?: string;
  base_image: string;
  git_ref?: string;
  npm_packages_json?: string;
  env_json?: string;
  memory_mb: number;
  nano_cpus?: number;
  ttl_seconds: number;
  created_at?: string;
}

export interface EphemeralContainerHistoryItem {
  id: string;
  container_docker_id?: string;
  name: string;
  template_id?: string | null;
  execution_id?: string | null;
  image_tag: string;
  status: string;
  started_at?: string | null;
  ttl_expires_at?: string | null;
  destroyed_at?: string | null;
  destroy_reason?: string | null;
}

export const containersFeatureApi = {
  runtimeStatus: () => api.get<RuntimeStatus>('/api/containers/runtime-status'),
  listImages: () => api.get<{ images: DockerImageItem[] }>('/api/containers/images'),
  buildCustomImage: (payload: {
    base_image: string;
    tag: string;
    npm_packages?: string[];
    env?: Record<string, string>;
    labels?: Record<string, string>;
  }) => api.post<{ ok: boolean; imageTag: string; logs?: string }>('/api/containers/images/build-custom', payload),
  listContainers: () =>
    api.get<{ available?: boolean; containers: ManagedContainerItem[]; ephemeral_runs?: EphemeralContainerHistoryItem[] }>('/api/containers'),
  spawnContainer: (payload: {
    name?: string;
    template_id?: string;
    image?: string;
    env?: Record<string, string>;
    memory_mb?: number;
    nano_cpus?: number;
    ttl_seconds?: number;
  }) => api.post<{ container: ManagedContainerItem }>('/api/containers/spawn', payload),
  restartContainer: (id: string) => api.post(`/api/containers/${encodeURIComponent(id)}/restart`),
  stopContainer: (id: string) => api.post(`/api/containers/${encodeURIComponent(id)}/stop`),
  destroyContainer: (id: string) => api.delete(`/api/containers/${encodeURIComponent(id)}`),
  listTemplates: () => api.get<{ templates: EphemeralTemplateItem[] }>('/api/containers/templates'),
  createTemplate: (payload: {
    name: string;
    description?: string;
    base_image: string;
    npm_packages?: string[];
    env?: Record<string, string>;
    memory_mb?: number;
    ttl_seconds?: number;
  }) => api.post<{ template: EphemeralTemplateItem }>('/api/containers/templates', payload),
  deleteTemplate: (id: string) => api.delete(`/api/containers/templates/${encodeURIComponent(id)}`),
};
