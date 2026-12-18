import { api, agentsApi } from '../../lib/api';

type AgentRecord = Awaited<ReturnType<typeof agentsApi.list>>['data']['agents'][number];

export interface ProvisionAgentPayload {
  name: string;
  host_type: 'kiri' | 'docker' | 'vps' | 'node';
  max_concurrent: number;
  browsers: string[];
  backend_url?: string;
}

export interface ProvisionAgentResponse {
  agent: AgentRecord;
  token: string;
  commands: {
    kiri_powershell?: string;
    docker_bash?: string;
    docker_powershell?: string;
    docker_compose?: string;
    vps_bash?: string;
    vps_systemd?: string;
    node_bash?: string;
    node_powershell?: string;
  };
}

export const agentsFeatureApi = {
  provision: (payload: ProvisionAgentPayload) =>
    api.post<ProvisionAgentResponse>('/api/agents/provision', payload),
  patch: (id: string, payload: { name?: string; max_concurrent?: number; draining?: boolean; host_type?: string }) =>
    api.patch<{ agent: AgentRecord }>(`/api/agents/${encodeURIComponent(id)}`, payload),
};
