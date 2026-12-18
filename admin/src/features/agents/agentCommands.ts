import { Monitor, Package, Server, Terminal } from 'lucide-react';
import { AgentRecord, HostType, ProvisionCommands } from '../../api';

export type WizardTab = 'kiri' | 'docker' | 'vps' | 'node';

export const HOST_PROFILES: {
  id: WizardTab;
  title: string;
  subtitle: string;
  badge: string;
  icon: typeof Monitor;
}[] = [
  {
    id: 'kiri',
    title: 'Kiri (Windows / Local)',
    subtitle: 'Ideal para rodar no próprio computador Windows com PowerShell.',
    badge: 'LOCAL',
    icon: Monitor,
  },
  {
    id: 'docker',
    title: 'Docker / Compose',
    subtitle: 'Container isolado com browsers Playwright prontos para uso.',
    badge: 'CONTAINER',
    icon: Package,
  },
  {
    id: 'vps',
    title: 'VPS Linux Remota',
    subtitle: 'Servidor dedicado Ubuntu/Debian via bash + serviço systemd.',
    badge: 'CLOUD / SSH',
    icon: Server,
  },
  {
    id: 'node',
    title: 'Node.js Nativo',
    subtitle: 'Execução direta via Node 20+ em Linux, macOS ou Windows.',
    badge: 'NATIVO',
    icon: Terminal,
  },
];

export const BROWSER_OPTIONS = [
  { id: 'chromium', label: 'Chromium' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'webkit', label: 'WebKit (Safari)' },
];

export function defaultBackendUrlFor(hostType: HostType): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocal = origin.includes('localhost') || origin.includes('127.0.0.1');
  if (hostType === 'docker') {
    return isLocal ? 'http://host.docker.internal:4000' : origin || 'http://host.docker.internal:4000';
  }
  if (hostType === 'vps') {
    return isLocal ? 'http://SEU_IP_OU_DOMINIO:4000' : origin;
  }
  return isLocal ? 'http://localhost:4000' : origin;
}

export function buildFallbackCommands(
  agent: AgentRecord,
  token: string,
  backendUrl: string
): ProvisionCommands {
  const slug = (agent.name || 'agent').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const maxC = agent.max_concurrent || 3;
  const dockerUrl = backendUrl
    .replace('localhost', 'host.docker.internal')
    .replace('127.0.0.1', 'host.docker.internal');

  return {
    kiri_powershell: `cd agent\n$env:AGENT_TOKEN="${token}"\n$env:BACKEND_URL="${backendUrl}"\n$env:AGENT_MAX_CONCURRENT="${maxC}"\n$env:AGENT_HOST_TYPE="kiri"\nnpm.cmd run start`,
    docker_compose: `services:\n  agent-${slug}:\n    build: ./agent\n    restart: unless-stopped\n    environment:\n      AGENT_TOKEN: ${token}\n      BACKEND_URL: ${dockerUrl}\n      AGENT_MAX_CONCURRENT: ${maxC}\n      AGENT_HOST_TYPE: docker\n    extra_hosts:\n      - "host.docker.internal:host-gateway"`,
    docker_bash: `docker build -t gostate-agent-${slug} ./agent && \\\ndocker run -d --name agent-${slug} --restart unless-stopped \\\n  --add-host=host.docker.internal:host-gateway \\\n  -e AGENT_TOKEN="${token}" \\\n  -e BACKEND_URL="${dockerUrl}" \\\n  -e AGENT_MAX_CONCURRENT="${maxC}" \\\n  gostate-agent-${slug}`,
    docker_powershell: `docker build -t gostate-agent-${slug} ./agent; \`\ndocker run -d --name agent-${slug} --restart unless-stopped \`\n  --add-host=host.docker.internal:host-gateway \`\n  -e "AGENT_TOKEN=${token}" \`\n  -e "BACKEND_URL=${dockerUrl}" \`\n  -e "AGENT_MAX_CONCURRENT=${maxC}" \`\n  gostate-agent-${slug}`,
    vps_bash: `curl -fsSL https://get.docker.com | sh\ngit clone <REPO_URL> gostate && cd gostate/agent\ndocker build -t gostate-agent-${slug} .\ndocker run -d --name agent-${slug} --restart unless-stopped \\\n  -e AGENT_TOKEN="${token}" \\\n  -e BACKEND_URL="${backendUrl}" \\\n  -e AGENT_MAX_CONCURRENT="${maxC}" \\\n  -e AGENT_HOST_TYPE=vps \\\n  gostate-agent-${slug}`,
    vps_systemd: `[Unit]\nDescription=goState Agent (${agent.name})\nAfter=network.target\n\n[Service]\nType=simple\nWorkingDirectory=/opt/gostate/agent\nEnvironment=AGENT_TOKEN=${token}\nEnvironment=BACKEND_URL=${backendUrl}\nEnvironment=AGENT_MAX_CONCURRENT=${maxC}\nEnvironment=AGENT_HOST_TYPE=vps\nExecStart=/usr/bin/npm run start\nRestart=always\nRestartSec=5\n\n[Install]\nWantedBy=multi-user.target`,
    node_bash: `cd agent\nAGENT_TOKEN="${token}" BACKEND_URL="${backendUrl}" AGENT_MAX_CONCURRENT="${maxC}" npm run start`,
    node_powershell: `cd agent\n$env:AGENT_TOKEN="${token}"; $env:BACKEND_URL="${backendUrl}"; $env:AGENT_MAX_CONCURRENT="${maxC}"; npm.cmd run start`,
  };
}

export function getCommandForTab(
  commands: ProvisionCommands,
  activeTab: WizardTab,
  subVariant: string
): { title: string; code: string; variants?: { id: string; label: string }[] } {
  if (activeTab === 'kiri') {
    return { title: 'PowerShell — Windows / Kiri Local', code: commands.kiri_powershell };
  }
  if (activeTab === 'docker') {
    const variants = [
      { id: 'default', label: 'docker-compose.yml' },
      { id: 'bash', label: 'Docker CLI (Linux/macOS)' },
      { id: 'ps', label: 'Docker CLI (PowerShell)' },
    ];
    const code =
      subVariant === 'bash'
        ? commands.docker_bash
        : subVariant === 'ps'
          ? commands.docker_powershell
          : commands.docker_compose;
    return { title: 'Container Docker com Playwright', code, variants };
  }
  if (activeTab === 'vps') {
    const variants = [
      { id: 'default', label: 'Instalação rápida (bash)' },
      { id: 'systemd', label: 'Serviço systemd (.service)' },
    ];
    const code = subVariant === 'systemd' ? commands.vps_systemd : commands.vps_bash;
    return { title: 'VPS Linux Remota (Ubuntu / Debian)', code, variants };
  }
  const variants = [
    { id: 'default', label: 'Linux / macOS (bash)' },
    { id: 'ps', label: 'Windows (PowerShell)' },
  ];
  const code = subVariant === 'ps' ? commands.node_powershell : commands.node_bash;
  return { title: 'Node.js Nativo', code, variants };
}
