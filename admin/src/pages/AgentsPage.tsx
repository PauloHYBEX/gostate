import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Plus,
  Trash2,
  RefreshCw,
  Copy,
  CheckCircle2,
  Loader2,
  Wifi,
  WifiOff,
  AlertTriangle,
  Terminal,
  Activity,
  Monitor,
  Server,
  Package,
  Cpu,
  Pencil,
  Check,
  X,
  PauseCircle,
  PlayCircle,
  KeyRound,
  PlugZap,
  Box,
} from 'lucide-react';
import {
  agentsApi,
  AgentRecord,
  HostType,
  ProvisionCommands,
} from '../api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { ToastBanner, ToastState } from '../components/Toast';

type WizardTab = 'kiri' | 'docker' | 'vps' | 'node';

const HOST_PROFILES: {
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
    badge: 'Local',
    icon: Monitor,
  },
  {
    id: 'docker',
    title: 'Docker / Compose',
    subtitle: 'Container isolado com browsers Playwright prontos para uso.',
    badge: 'Container',
    icon: Package,
  },
  {
    id: 'vps',
    title: 'VPS Linux Remota',
    subtitle: 'Servidor dedicado Ubuntu/Debian via bash + serviço systemd.',
    badge: 'Cloud / SSH',
    icon: Server,
  },
  {
    id: 'node',
    title: 'Node.js Nativo',
    subtitle: 'Execução direta via Node 20+ em Linux, macOS ou Windows.',
    badge: 'Nativo',
    icon: Terminal,
  },
];

const BROWSER_OPTIONS = [
  { id: 'chromium', label: 'Chromium' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'webkit', label: 'WebKit (Safari)' },
];

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  const normalized = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(normalized));
  } catch {
    return d;
  }
}

function timeSince(d: string | null | undefined) {
  if (!d) return 'nunca conectado';
  const normalized = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
  const diff = Math.max(0, Math.round((Date.now() - new Date(normalized).getTime()) / 1000));
  if (diff < 60) return `${diff}s atrás`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  return `${Math.floor(diff / 86400)}d atrás`;
}

function defaultBackendUrlFor(hostType: HostType): string {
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

function buildFallbackCommands(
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

function ProvisionWizardModal({
  initialResult,
  liveAgents,
  onClose,
  onProvisioned,
}: {
  initialResult?: {
    agent: AgentRecord;
    token: string;
    commands?: ProvisionCommands;
    backendUrl?: string;
  } | null;
  liveAgents: AgentRecord[];
  onClose: () => void;
  onProvisioned: () => void;
}) {
  const [step, setStep] = useState<'configure' | 'connect'>(initialResult ? 'connect' : 'configure');
  const [name, setName] = useState('');
  const [hostType, setHostType] = useState<HostType>('kiri');
  const [maxConcurrent, setMaxConcurrent] = useState(3);
  const [browsers, setBrowsers] = useState<string[]>(['chromium']);
  const [backendUrl, setBackendUrl] = useState(() => defaultBackendUrlFor('kiri'));
  const [error, setError] = useState('');

  const [provisioned, setProvisioned] = useState<{
    agent: AgentRecord;
    token: string;
    commands: ProvisionCommands;
  } | null>(() => {
    if (!initialResult) return null;
    const cmds =
      initialResult.commands ||
      buildFallbackCommands(
        initialResult.agent,
        initialResult.token,
        initialResult.backendUrl || defaultBackendUrlFor((initialResult.agent.host_type as HostType) || 'docker')
      );
    return { agent: initialResult.agent, token: initialResult.token, commands: cmds };
  });

  const [activeTab, setActiveTab] = useState<WizardTab>(
    ((initialResult?.agent?.host_type as WizardTab) || 'kiri')
  );
  const [subVariant, setSubVariant] = useState<string>('default');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleHostChange = (next: HostType) => {
    setHostType(next);
    setBackendUrl(defaultBackendUrlFor(next));
  };

  const toggleBrowser = (b: string) => {
    setBrowsers((prev) =>
      prev.includes(b) ? (prev.length > 1 ? prev.filter((x) => x !== b) : prev) : [...prev, b]
    );
  };

  const provision = useMutation({
    mutationFn: () =>
      agentsApi.provision({
        name: name.trim(),
        host_type: hostType,
        max_concurrent: maxConcurrent,
        browsers,
        backend_url: backendUrl.trim() || undefined,
      }),
    onSuccess: (res) => {
      const { agent, token, commands } = res.data;
      setProvisioned({
        agent,
        token,
        commands: commands || buildFallbackCommands(agent, token, backendUrl),
      });
      setActiveTab(hostType);
      setSubVariant('default');
      setStep('connect');
      onProvisioned();
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error || 'Falha ao provisionar agente.');
    },
  });

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    });
  };

  const liveMatch = provisioned
    ? liveAgents.find((a) => a.id === provisioned.agent.id)
    : undefined;
  const isConnectedNow = liveMatch && liveMatch.status !== 'offline';

  const getCommandForTab = (): { title: string; code: string; variants?: { id: string; label: string }[] } => {
    if (!provisioned) return { title: '', code: '' };
    const c = provisioned.commands;
    if (activeTab === 'kiri') {
      return { title: 'PowerShell — Windows / Kiri Local', code: c.kiri_powershell };
    }
    if (activeTab === 'docker') {
      const variants = [
        { id: 'default', label: 'docker-compose.yml' },
        { id: 'bash', label: 'Docker CLI (Linux/macOS)' },
        { id: 'ps', label: 'Docker CLI (PowerShell)' },
      ];
      const code =
        subVariant === 'bash'
          ? c.docker_bash
          : subVariant === 'ps'
            ? c.docker_powershell
            : c.docker_compose;
      return { title: 'Container Docker com Playwright', code, variants };
    }
    if (activeTab === 'vps') {
      const variants = [
        { id: 'default', label: 'Instalação rápida (bash)' },
        { id: 'systemd', label: 'Serviço systemd (.service)' },
      ];
      const code = subVariant === 'systemd' ? c.vps_systemd : c.vps_bash;
      return { title: 'VPS Linux Remota (Ubuntu / Debian)', code, variants };
    }
    const variants = [
      { id: 'default', label: 'Linux / macOS (bash)' },
      { id: 'ps', label: 'Windows (PowerShell)' },
    ];
    const code = subVariant === 'ps' ? c.node_powershell : c.node_bash;
    return { title: 'Node.js Nativo', code, variants };
  };

  const activeCommand = getCommandForTab();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-title"
        className="card flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{ background: 'var(--sidebar-active-bg)', color: 'var(--primary)' }}
            >
              <PlugZap className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="eyebrow">
                {step === 'configure' ? 'Passo 1 de 2 · Configurar nó' : 'Passo 2 de 2 · Conectar agente'}
              </span>
              <h2 id="wizard-title" className="truncate text-base font-semibold" style={{ color: 'var(--text)' }}>
                {step === 'configure'
                  ? 'Conectar Novo Agente / VPS'
                  : `Instalar "${provisioned?.agent.name}"`}
              </h2>
            </div>
          </div>

          <button type="button" className="btn-ghost !p-1.5" onClick={onClose} aria-label="Fechar assistente">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {step === 'configure' ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="wiz-name" className="field-label mb-1">
                    Nome do agente
                  </label>
                  <p className="field-hint mb-1.5">Identificação amigável para a frota.</p>
                  <input
                    id="wiz-name"
                    className="input"
                    placeholder="Ex: kiri-windows-01 ou vps-prod-sp"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                  />
                </div>

                <div>
                  <label htmlFor="wiz-parallel" className="field-label mb-1">
                    Execuções paralelas
                  </label>
                  <p className="field-hint mb-1.5">Recomendado: 2–4 por vCPU/2 GB RAM.</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-secondary !min-h-10 !w-10 !px-0 font-bold"
                      onClick={() => setMaxConcurrent((n) => Math.max(1, n - 1))}
                      aria-label="Diminuir paralelismo"
                    >
                      −
                    </button>
                    <input
                      id="wiz-parallel"
                      type="number"
                      min={1}
                      max={20}
                      className="input text-center font-mono font-bold tabular-nums"
                      value={maxConcurrent}
                      onChange={(e) =>
                        setMaxConcurrent(Math.min(20, Math.max(1, Number(e.target.value) || 1)))
                      }
                    />
                    <button
                      type="button"
                      className="btn-secondary !min-h-10 !w-10 !px-0 font-bold"
                      onClick={() => setMaxConcurrent((n) => Math.min(20, n + 1))}
                      aria-label="Aumentar paralelismo"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Host type selector */}
              <div>
                <span className="field-label mb-1">Onde este agente vai rodar?</span>
                <p className="field-hint mb-2">
                  Escolha o ambiente para gerar o script pronto com token e endereço do backend.
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {HOST_PROFILES.map((p) => {
                    const Icon = p.icon;
                    const selected = hostType === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleHostChange(p.id)}
                        className="flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                        style={{
                          borderColor: selected ? 'var(--primary)' : 'var(--border)',
                          background: selected ? 'var(--sidebar-active-bg)' : 'var(--surface-2)',
                        }}
                      >
                        <Icon
                          className="mt-0.5 h-5 w-5 shrink-0"
                          style={{ color: selected ? 'var(--primary)' : 'var(--text-muted)' }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                              {p.title}
                            </span>
                            <span className="status-pill text-[10px]" data-tone={selected ? 'primary' : 'neutral'}>
                              {p.badge}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            {p.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="wiz-backend" className="field-label mb-1">
                    URL do Backend acessível pelo agente
                  </label>
                  <p className="field-hint mb-1.5">
                    Containers Docker locais devem usar <code className="font-mono">host.docker.internal:4000</code>.
                  </p>
                  <input
                    id="wiz-backend"
                    className="input font-mono text-xs"
                    value={backendUrl}
                    onChange={(e) => setBackendUrl(e.target.value)}
                    placeholder="http://localhost:4000"
                  />
                </div>

                <div>
                  <span className="field-label mb-1">Navegadores suportados</span>
                  <p className="field-hint mb-1.5">Motores Playwright habilitados neste nó.</p>
                  <div className="flex flex-wrap gap-2">
                    {BROWSER_OPTIONS.map((b) => {
                      const active = browsers.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleBrowser(b.id)}
                          className="rounded-lg border px-3 py-2 text-xs font-semibold transition-colors"
                          style={{
                            borderColor: active ? 'var(--primary)' : 'var(--border)',
                            background: active ? 'var(--sidebar-active-bg)' : 'var(--surface-2)',
                            color: active ? 'var(--primary)' : 'var(--text-muted)',
                          }}
                        >
                          {b.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs"
                  style={{
                    background: 'color-mix(in srgb, var(--error) 12%, var(--surface-1))',
                    color: 'var(--error)',
                  }}
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </>
          ) : provisioned ? (
            <>
              {/* Live connection status banner */}
              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs"
                style={{
                  borderColor: isConnectedNow
                    ? 'color-mix(in srgb, var(--success) 45%, var(--border))'
                    : 'var(--border)',
                  background: isConnectedNow
                    ? 'color-mix(in srgb, var(--success) 10%, var(--surface-1))'
                    : 'var(--surface-2)',
                }}
              >
                <div className="flex items-center gap-2.5">
                  {isConnectedNow ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--success)' }} aria-hidden="true" />
                  ) : (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  )}
                  <span style={{ color: 'var(--text)' }}>
                    {isConnectedNow
                      ? `Agente "${provisioned.agent.name}" conectado e pronto para receber testes!`
                      : 'Aguardando primeira conexão do agente... Execute o comando abaixo no servidor/máquina.'}
                  </span>
                </div>
                <span className="status-pill" data-tone={isConnectedNow ? 'success' : 'warning'}>
                  {isConnectedNow ? 'Online' : 'Aguardando'}
                </span>
              </div>

              {/* Token block */}
              <div className="card-muted p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow">Token de Autenticação (exibição única)</span>
                  <button
                    type="button"
                    className="btn-ghost !min-h-7 !px-2 text-xs"
                    style={{ color: copiedKey === 'token' ? 'var(--success)' : 'var(--primary)' }}
                    onClick={() => copyText('token', provisioned.token)}
                  >
                    {copiedKey === 'token' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedKey === 'token' ? 'Token copiado' : 'Copiar token'}</span>
                  </button>
                </div>
                <div className="code-block p-3 font-mono text-xs break-all select-all" style={{ color: 'var(--primary)' }}>
                  {provisioned.token}
                </div>
              </div>

              {/* Platform tabs */}
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5 border-b pb-3" style={{ borderColor: 'var(--border)' }}>
                  {HOST_PROFILES.map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setSubVariant('default');
                        }}
                        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors"
                        style={
                          active
                            ? { background: 'var(--action)', color: '#ffffff' }
                            : { background: 'var(--surface-2)', color: 'var(--text-muted)' }
                        }
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tab.title}</span>
                      </button>
                    );
                  })}
                </div>

                {activeCommand.variants && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeCommand.variants.map((v) => {
                      const active = subVariant === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSubVariant(v.id)}
                          className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                          style={{
                            borderColor: active ? 'var(--primary)' : 'var(--border)',
                            background: active ? 'var(--sidebar-active-bg)' : 'transparent',
                            color: active ? 'var(--primary)' : 'var(--text-muted)',
                          }}
                        >
                          {v.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="code-block overflow-hidden">
                  <div
                    className="flex items-center justify-between border-b px-3.5 py-2"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {activeCommand.title}
                    </span>
                    <button
                      type="button"
                      className="btn-ghost !min-h-7 !px-2 text-xs"
                      style={{ color: copiedKey === 'cmd' ? 'var(--success)' : 'var(--primary)' }}
                      onClick={() => copyText('cmd', activeCommand.code)}
                    >
                      {copiedKey === 'cmd' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'cmd' ? 'Copiado!' : 'Copiar comando'}</span>
                    </button>
                  </div>
                  <pre className="max-h-64 overflow-auto p-4 text-xs leading-relaxed whitespace-pre">
                    {activeCommand.code}
                  </pre>
                </div>

                <div className="card-muted p-3.5 text-xs space-y-1.5" style={{ color: 'var(--text-muted)' }}>
                  <p className="font-semibold" style={{ color: 'var(--text)' }}>
                    Passos rápidos para ativação
                  </p>
                  <p>1. Abra o terminal na máquina/VPS de destino (dentro da pasta <code className="font-mono">gostate</code> se for execução local).</p>
                  <p>2. Cole e execute o comando acima — o token, URL do backend e paralelismo já estão configurados.</p>
                  <p>3. Em poucos segundos o status mudará automaticamente para <strong style={{ color: 'var(--success)' }}>Online</strong>.</p>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3.5"
          style={{ borderColor: 'var(--border)' }}
        >
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {step === 'configure'
              ? 'O token gerado será exibido uma única vez.'
              : 'Você pode ajustar paralelismo ou drenar o nó a qualquer momento.'}
          </span>

          <div className="flex items-center gap-2">
            {step === 'configure' ? (
              <>
                <button type="button" className="btn-secondary" onClick={onClose}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!name.trim() || provision.isPending}
                  onClick={() => {
                    setError('');
                    provision.mutate();
                  }}
                >
                  {provision.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Terminal className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Provisionar e Gerar Comandos</span>
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary" onClick={onClose}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Concluir</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AgentsPage() {
  const qc = useQueryClient();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardInitial, setWizardInitial] = useState<{
    agent: AgentRecord;
    token: string;
    commands?: ProvisionCommands;
    backendUrl?: string;
  } | null>(null);

  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AgentRecord | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = (message: string, tone: ToastState['tone'] = 'info') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 3500);
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-agents'],
    queryFn: () => agentsApi.list(),
  });
  const agents: AgentRecord[] = data?.data?.agents || [];

  useThrottledQueryInvalidation(
    ['agent:online', 'agent:offline', 'agent:capacity', 'pulse:update'],
    [['admin-agents'], ['admin-overview']],
    800
  );

  const fleetTotals = useMemo(() => {
    let online = 0;
    let busy = 0;
    let draining = 0;
    let activeSlots = 0;
    let maxConcurrent = 0;
    for (const a of agents) {
      if (a.status === 'online') online++;
      if (a.status === 'busy') busy++;
      if (a.draining) draining++;
      activeSlots += Number(a.active_slots || 0);
      if (a.status !== 'offline') {
        maxConcurrent += Number(a.max_concurrent ?? a.capabilities?.max_concurrent ?? 3);
      }
    }
    return { online, busy, draining, activeSlots, maxConcurrent };
  }, [agents]);

  const patchAgent = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof agentsApi.patch>[1] }) =>
      agentsApi.patch(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-agents'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setEditingNameId(null);
    },
    onError: (err: any) => notify(err?.response?.data?.error || 'Erro ao atualizar agente.', 'error'),
  });

  const removeAgent = useMutation({
    mutationFn: (id: string) => agentsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-agents'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setConfirmDelete(null);
      notify('Agente revogado e removido da frota.', 'info');
    },
    onError: () => notify('Erro ao remover agente.', 'error'),
  });

  const checkStatus = async (id: string) => {
    setCheckingId(id);
    try {
      const res = await agentsApi.checkStatus(id);
      const { status, changed, message } = res.data;
      notify(message || `Status verificado: ${status}`, changed ? 'info' : 'success');
      qc.invalidateQueries({ queryKey: ['admin-agents'] });
    } catch {
      notify('Erro ao verificar status do agente.', 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const reconnectWithNewToken = async (agent: AgentRecord) => {
    try {
      const res = await agentsApi.regenerateToken(agent.id);
      setWizardInitial({
        agent,
        token: res.data.token,
        backendUrl: defaultBackendUrlFor((agent.host_type as HostType) || 'docker'),
      });
      setWizardOpen(true);
      notify('Novo token gerado para reconexão.', 'info');
    } catch {
      notify('Erro ao gerar novo token do agente.', 'error');
    }
  };

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

      {wizardOpen && (
        <ProvisionWizardModal
          initialResult={wizardInitial}
          liveAgents={agents}
          onClose={() => {
            setWizardOpen(false);
            setWizardInitial(null);
          }}
          onProvisioned={() => {
            qc.invalidateQueries({ queryKey: ['admin-agents'] });
            qc.invalidateQueries({ queryKey: ['admin-overview'] });
          }}
        />
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-agent-title"
            className="card w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{
                  background: 'color-mix(in srgb, var(--error) 14%, var(--surface-1))',
                  color: 'var(--error)',
                }}
              >
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="revoke-agent-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
                  Revogar e remover agente
                </h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                  Remover <strong style={{ color: 'var(--text)' }}>{confirmDelete.name}</strong> invalidará seu token imediatamente. Execuções históricas serão preservadas.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={removeAgent.isPending}
                onClick={() => removeAgent.mutate(confirmDelete.id)}
              >
                {removeAgent.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Revogar agente</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Orquestração de Nós</span>
          <h1 className="mt-1 flex items-center gap-2.5">
            <Bot className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Frota de Agentes</span>
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Provisione máquinas locais (Kiri), containers Docker ou VPS remotas e ajuste slots paralelos em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/containers" className="btn-secondary">
            <Box className="h-4 w-4" aria-hidden="true" />
            <span>Containers & Efêmeros</span>
          </Link>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setWizardInitial(null);
              setWizardOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Conectar Novo Agente / VPS</span>
          </button>
        </div>
      </header>

      {/* Fleet Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="eyebrow">Nós Cadastrados</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--text)' }}>
            {agents.length}
          </p>
        </div>
        <div className="card p-4">
          <p className="eyebrow">Disponíveis / Ocupados</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--success)' }}>
            {fleetTotals.online} <span className="text-sm font-normal" style={{ color: 'var(--text-muted)' }}>/ {fleetTotals.busy} busy</span>
          </p>
        </div>
        <div className="card p-4">
          <p className="eyebrow">Slots em Uso</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--primary)' }}>
            {fleetTotals.activeSlots}{' '}
            <span className="text-sm font-normal" style={{ color: 'var(--text-muted)' }}>
              / {fleetTotals.maxConcurrent}
            </span>
          </p>
        </div>
        <div className="card p-4">
          <p className="eyebrow">Em Dreno (Pausados)</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: fleetTotals.draining > 0 ? 'var(--warning)' : 'var(--text-muted)' }}>
            {fleetTotals.draining}
          </p>
        </div>
      </div>

      {/* Agent Cards */}
      {isLoading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>Carregando frota de agentes...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--error)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível listar os agentes.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : agents.length === 0 ? (
        <div className="card p-12 text-center space-y-3">
          <Bot className="mx-auto h-10 w-10" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Nenhum agente conectado à frota
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs" style={{ color: 'var(--text-muted)' }}>
              Use o assistente para gerar um comando pronto para Kiri (Windows), Docker Compose, VPS Linux ou Node.js.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setWizardInitial(null);
              setWizardOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Conectar primeiro agente</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {agents.map((agent) => {
            const maxC = Math.max(1, Number(agent.max_concurrent ?? agent.capabilities?.max_concurrent ?? 3));
            const activeSlots = Number(agent.active_slots ?? 0);
            const loadPct = Math.min(100, Math.round((activeSlots / maxC) * 100));
            const browsers = agent.capabilities?.browsers || ['chromium'];
            const metrics = agent.system_metrics || {};
            const isOnline = agent.status === 'online' || agent.status === 'busy';
            const statusTone =
              agent.status === 'online'
                ? 'success'
                : agent.status === 'busy'
                  ? 'warning'
                  : 'neutral';
            const statusLabel =
              agent.status === 'online'
                ? 'Online'
                : agent.status === 'busy'
                  ? 'Capacidade Máx.'
                  : 'Offline';

            return (
              <article key={agent.id} className="card p-5 space-y-4">
                {/* Top row: Name + status */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        background: isOnline ? 'var(--sidebar-active-bg)' : 'var(--surface-2)',
                        color: isOnline ? 'var(--primary)' : 'var(--text-muted)',
                      }}
                    >
                      {agent.status === 'busy' ? (
                        <Activity className="h-5 w-5" aria-hidden="true" />
                      ) : agent.status === 'online' ? (
                        <Wifi className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <WifiOff className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      {editingNameId === agent.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            aria-label="Novo nome do agente"
                            className="input !min-h-8 text-sm"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && draftName.trim()) {
                                patchAgent.mutate({ id: agent.id, payload: { name: draftName.trim() } });
                              } else if (e.key === 'Escape') {
                                setEditingNameId(null);
                              }
                            }}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn-primary !min-h-8 !px-2.5"
                            disabled={!draftName.trim() || patchAgent.isPending}
                            onClick={() =>
                              patchAgent.mutate({ id: agent.id, payload: { name: draftName.trim() } })
                            }
                            aria-label="Salvar nome"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn-ghost !min-h-8 !px-2"
                            onClick={() => setEditingNameId(null)}
                            aria-label="Cancelar edição"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <h2 className="truncate text-base font-semibold" style={{ color: 'var(--text)' }}>
                            {agent.name}
                          </h2>
                          <button
                            type="button"
                            className="btn-ghost !p-1"
                            aria-label={`Renomear ${agent.name}`}
                            title="Renomear agente"
                            onClick={() => {
                              setEditingNameId(agent.id);
                              setDraftName(agent.name);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      <p className="mt-0.5 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        Heartbeat: {timeSince(agent.last_heartbeat)}
                        {agent.last_heartbeat ? ` (${formatDate(agent.last_heartbeat)})` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="status-pill uppercase font-mono text-[10px]" data-tone="neutral">
                      {agent.host_type || 'docker'}
                    </span>
                    <span className="status-pill" data-tone={statusTone}>
                      {statusLabel}
                    </span>
                    {agent.draining && (
                      <span className="status-pill" data-tone="warning">
                        Drenando
                      </span>
                    )}
                  </div>
                </div>

                {/* Slot Capacity Bar */}
                <div className="card-muted p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium" style={{ color: 'var(--text)' }}>
                      Capacidade de execução simultânea
                    </span>
                    <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--primary)' }}>
                      {activeSlots} / {maxC} slots ({loadPct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-3)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${loadPct}%`,
                        background:
                          loadPct >= 90
                            ? 'var(--warning)'
                            : activeSlots > 0
                              ? 'var(--action)'
                              : 'var(--border)',
                      }}
                    />
                  </div>
                </div>

                {/* Telemetry + Inline Max Concurrent Adjuster */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="card-muted p-3 space-y-1 text-xs">
                    <p className="eyebrow">Telemetria do Nó</p>
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Plataforma</span>
                      <span className="font-mono" style={{ color: 'var(--text)' }}>
                        {metrics.platform || agent.capabilities?.os || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Memória / CPU</span>
                      <span className="font-mono tabular-nums" style={{ color: 'var(--text)' }}>
                        {metrics.memoryMb ? `${metrics.memoryMb} MB` : '—'}
                        {typeof metrics.cpuLoad === 'number' ? ` · ${metrics.cpuLoad.toFixed(2)} load` : ''}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-muted)' }}>Navegadores</span>
                      <span className="font-mono" style={{ color: 'var(--text)' }}>
                        {browsers.join(', ')}
                      </span>
                    </div>
                  </div>

                  <div className="card-muted flex flex-col justify-between p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="eyebrow">Ajustar Paralelismo</span>
                      <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        className="btn-secondary !min-h-8 !w-9 !px-0 text-sm font-bold"
                        disabled={maxC <= 1 || patchAgent.isPending}
                        onClick={() =>
                          patchAgent.mutate({ id: agent.id, payload: { max_concurrent: Math.max(1, maxC - 1) } })
                        }
                        aria-label={`Reduzir slots de ${agent.name}`}
                      >
                        −
                      </button>
                      <span className="font-mono text-sm font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                        {maxC}x
                      </span>
                      <button
                        type="button"
                        className="btn-secondary !min-h-8 !w-9 !px-0 text-sm font-bold"
                        disabled={maxC >= 20 || patchAgent.isPending}
                        onClick={() =>
                          patchAgent.mutate({ id: agent.id, payload: { max_concurrent: Math.min(20, maxC + 1) } })
                        }
                        aria-label={`Aumentar slots de ${agent.name}`}
                      >
                        +
                      </button>
                    </div>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      Atualiza em tempo real (1–20 slots).
                    </p>
                  </div>
                </div>

                {/* Action Footer */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-secondary !min-h-8 !px-3 text-xs"
                      disabled={patchAgent.isPending}
                      onClick={() =>
                        patchAgent.mutate({ id: agent.id, payload: { draining: !agent.draining } })
                      }
                    >
                      {agent.draining ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" style={{ color: 'var(--success)' }} aria-hidden="true" />
                          <span>Retomar fila</span>
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" style={{ color: 'var(--warning)' }} aria-hidden="true" />
                          <span>Drenar nó</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="btn-secondary !min-h-8 !px-3 text-xs"
                      onClick={() => reconnectWithNewToken(agent)}
                      title="Gerar novo token e exibir comandos de conexão"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Novo token / Conectar</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="btn-ghost !p-2"
                      aria-label={`Verificar status de ${agent.name}`}
                      title="Verificar heartbeat agora"
                      disabled={checkingId === agent.id}
                      onClick={() => checkStatus(agent.id)}
                    >
                      {checkingId === agent.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      className="btn-ghost !p-2 hover:!text-[var(--error)]"
                      aria-label={`Revogar ${agent.name}`}
                      title="Revogar e remover"
                      onClick={() => setConfirmDelete(agent)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
