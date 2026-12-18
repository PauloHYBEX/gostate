import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { agentsApi } from '../lib/api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { extractApiError, formatDate, timeSince } from '@shared/formatters';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { resolveAdminUrl } from '../components/Layout';
import { useToast } from '../components/Toast';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { agentsFeatureApi, type ProvisionAgentResponse } from '../features/agents/api';

type AgentRecord = Awaited<ReturnType<typeof agentsApi.list>>['data']['agents'][number];

interface AgentCapabilities {
  browsers?: string[];
  max_concurrent?: number;
}

interface AgentSystemMetrics {
  memoryMb?: number;
  platform?: string;
  queuedCount?: number;
}
import CodeViewer from '../features/shared/CodeViewer';

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export default function AgentsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const adminUrl = resolveAdminUrl();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['agents'],
    queryFn: () => agentsApi.list(),
  });

  useThrottledQueryInvalidation(
    ['agent:online', 'agent:offline', 'agent:busy', 'agent:capacity', 'exec:started', 'exec:finished'],
    [['agents']],
    800
  );

  const copyId = (id: string) => {
    navigator.clipboard.writeText(id).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  const agents: AgentRecord[] = data?.data?.agents || [];
  const onlineCount = agents.filter((a) => a.status === 'online').length;
  const busyCount = agents.filter((a) => a.status === 'busy').length;
  const offlineCount = agents.filter((a) => a.status === 'offline').length;
  const totalSlots = agents.reduce((sum, a) => sum + (a.status !== 'offline' ? Number(a.max_concurrent || 1) : 0), 0);
  const activeSlots = agents.reduce((sum, a) => sum + Number(a.active_slots || 0), 0);

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="min-w-0">
          <span className="oc-eyebrow mb-1.5">Infraestrutura de Execução</span>
          <h1>Agentes de Execução</h1>
          <p className="font-mono text-xs mt-1 tabular-nums" style={{ color: 'var(--muted-2)' }}>
            {onlineCount} online · {busyCount} ocupados · {offlineCount} offline · {activeSlots}/{totalSlots} slots em uso
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={() => setShowWizard(true)} className="btn-primary">
              <Plus className="w-4 h-4" />
              <span>Conectar Agente / VPS</span>
            </button>
            <a
              href={`${adminUrl}/agents`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--rose)' }} />
              <span>Torre Fleet</span>
            </a>
          </div>
        )}
      </header>

      {agents.length > 0 && (
        <section className="oc-ribbon" aria-label="Capacidade da frota">
          <div>
            <p className="oc-eyebrow">Agentes Online</p>
            <p className="font-mono text-2xl font-bold mt-1.5 tabular-nums" style={{ color: 'var(--emerald)' }}>
              {onlineCount + busyCount}
            </p>
          </div>
          <div>
            <p className="oc-eyebrow">Slots em Uso</p>
            <p className="font-mono text-2xl font-bold mt-1.5 tabular-nums" style={{ color: 'var(--cyan)' }}>
              {activeSlots} / {totalSlots}
            </p>
          </div>
          <div>
            <p className="oc-eyebrow">Slots Livres</p>
            <p className="font-mono text-2xl font-bold mt-1.5 tabular-nums">
              {Math.max(0, totalSlots - activeSlots)}
            </p>
          </div>
          <div>
            <p className="oc-eyebrow">Drenando</p>
            <p className="font-mono text-2xl font-bold mt-1.5 tabular-nums" style={{ color: 'var(--amber)' }}>
              {agents.filter((a) => Boolean(a.draining)).length}
            </p>
          </div>
        </section>
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error" style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}>
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar os agentes.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : agents.length === 0 ? (
        <div className="oc-pane p-10 flex flex-col items-center text-center max-w-lg mx-auto space-y-4">
          <span className="section-icon h-12 w-12">
            <Server className="w-6 h-6" />
          </span>
          <div className="space-y-1">
            <p className="font-mono font-semibold text-base">Nenhum agente registrado</p>
            <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
              Conecte um agente local (Kiri/Node), container Docker ou VPS Linux para executar testes em paralelo.
            </p>
          </div>
          {isAdmin && (
            <button type="button" onClick={() => setShowWizard(true)} className="btn-primary">
              <Plus className="w-4 h-4" /> Conectar Novo Agente
            </button>
          )}
        </div>
      ) : (
        <div className="oc-mosaic grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 rounded-[6px] overflow-hidden border border-[var(--hair)] cv-auto">
          {agents.map((agent) => {
            const caps = parseJsonSafe<AgentCapabilities>(agent.capabilities, {});
            const sys = parseJsonSafe<AgentSystemMetrics>(agent.system_metrics, {});
            const browsers: string[] = caps.browsers || ['chromium'];
            const maxConcurrent = Number(agent.max_concurrent ?? caps.max_concurrent ?? 1);
            const active = Number(agent.active_slots ?? 0);
            const draining = Boolean(agent.draining);
            const pct = maxConcurrent > 0 ? Math.min(100, Math.round((active / maxConcurrent) * 100)) : 0;
            const isOnline = agent.status === 'online' || agent.status === 'busy';

            return (
              <article key={agent.id} className="oc-mosaic-cell p-4 space-y-3.5 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="section-icon"
                      style={{
                        color:
                          agent.status === 'busy'
                            ? 'var(--amber)'
                            : isOnline
                              ? 'var(--emerald)'
                              : 'var(--muted)',
                      }}
                    >
                      {agent.status === 'busy' ? <Activity className="w-4 h-4" /> : <Server className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-mono text-sm font-bold truncate">{agent.name}</h2>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold"
                          style={{
                            color:
                              agent.status === 'busy'
                                ? 'var(--amber)'
                                : isOnline
                                  ? 'var(--emerald)'
                                  : 'var(--muted)',
                          }}
                        >
                          <Wifi className="w-3 h-3" />
                          {agent.status === 'busy' ? 'Ocupado' : isOnline ? 'Online' : 'Offline'}
                        </span>
                        <span className="oc-role-badge">{agent.host_type || 'docker'}</span>
                        {draining && (
                          <span className="oc-role-badge" data-tone="amber">
                            Draining
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-[4px] border border-[var(--hair)] bg-[var(--deep)] p-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span style={{ color: 'var(--muted-2)' }}>Capacidade de Slots</span>
                    <span className="font-bold tabular-nums">
                      {active} / {maxConcurrent}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-[2px] overflow-hidden bg-[var(--hair)]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${pct}%`,
                        background: pct >= 90 ? 'var(--amber)' : 'var(--emerald)',
                      }}
                    />
                  </div>
                  {(sys.memoryMb || sys.platform || sys.queuedCount != null) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                      <Cpu className="w-3 h-3" />
                      {sys.platform && <span>{sys.platform}</span>}
                      {sys.memoryMb && <span>· {sys.memoryMb} MB RAM</span>}
                      {sys.queuedCount != null && <span>· Fila: {sys.queuedCount}</span>}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {browsers.map((b) => (
                    <span key={b} className="oc-role-badge" data-tone="cyan">
                      {b}
                    </span>
                  ))}
                </div>

                <div className="mt-auto pt-2.5 border-t border-[var(--hair)] flex items-center justify-between gap-2 font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                  <span className="truncate">
                    {agent.last_heartbeat ? `${timeSince(agent.last_heartbeat)} · ${formatDate(agent.last_heartbeat)}` : 'Nunca conectado'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyId(agent.id)}
                    className="inline-flex items-center gap-1 hover:text-[var(--ink)] cursor-pointer shrink-0"
                    title="Copiar ID do agente"
                  >
                    {copiedId === agent.id ? <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--emerald)' }} /> : <Copy className="w-3 h-3" />}
                    #{agent.id.slice(0, 8)}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showWizard && isAdmin && (
        <AgentProvisionWizard
          onClose={() => setShowWizard(false)}
          onCreated={() => {
            qc.invalidateQueries({ queryKey: ['agents'] });
            toast.success('Agente provisionado! Execute o comando gerado no host.');
          }}
        />
      )}
    </div>
  );
}

function AgentProvisionWizard({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [hostType, setHostType] = useState<'kiri' | 'docker' | 'vps' | 'node'>('docker');
  const [maxConcurrent, setMaxConcurrent] = useState(3);
  const [browsers, setBrowsers] = useState<string[]>(['chromium']);
  const [cmdTab, setCmdTab] = useState<'primary' | 'secondary'>('primary');
  const [result, setResult] = useState<ProvisionAgentResponse | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const provision = useMutation({
    mutationFn: () =>
      agentsFeatureApi.provision({
        name: name.trim(),
        host_type: hostType,
        max_concurrent: maxConcurrent,
        browsers,
        backend_url: typeof window !== 'undefined' ? window.location.origin : undefined,
      }),
    onSuccess: (res) => {
      setResult(res.data);
      onCreated();
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro ao provisionar agente')),
  });

  const toggleBrowser = (b: string) => {
    setBrowsers((prev) => (prev.includes(b) ? (prev.length > 1 ? prev.filter((x) => x !== b) : prev) : [...prev, b]));
  };

  const commandText = (() => {
    if (!result?.commands) return '';
    const c = result.commands;
    if (hostType === 'kiri') return c.kiri_powershell || c.node_powershell || '';
    if (hostType === 'docker') return cmdTab === 'primary' ? c.docker_bash || c.docker_compose || '' : c.docker_compose || c.docker_powershell || '';
    if (hostType === 'vps') return cmdTab === 'primary' ? c.vps_bash || '' : c.vps_systemd || '';
    return cmdTab === 'primary' ? c.node_bash || '' : c.node_powershell || '';
  })();

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Provisionamento"
      title="Conectar Novo Agente / VPS"
      ariaLabel="Wizard de conexão de agente"
      size="lg"
    >
      <div className="p-5 space-y-4">
        {!result ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="oc-label mb-0">
                Nome do Agente *
                <input
                  className="input mt-1.5"
                  placeholder="Ex.: worker-vps-sp-01"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <label className="oc-label mb-0">
                Slots Paralelos (max_concurrent)
                <input
                  type="number"
                  min={1}
                  max={20}
                  className="input mt-1.5 font-mono"
                  value={maxConcurrent}
                  onChange={(e) => setMaxConcurrent(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="oc-label mb-0">Ambiente de Hospedagem</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  { id: 'docker', label: 'Docker' },
                  { id: 'kiri', label: 'Kiri (Windows)' },
                  { id: 'vps', label: 'VPS Linux' },
                  { id: 'node', label: 'Node.js Nativo' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHostType(opt.id)}
                    className="rounded-[4px] border py-2 font-mono text-xs font-semibold cursor-pointer transition-colors"
                    style={
                      hostType === opt.id
                        ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                        : { borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="oc-label mb-0">Browsers Suportados</span>
              <div className="flex flex-wrap gap-2">
                {['chromium', 'firefox', 'webkit'].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => toggleBrowser(b)}
                    className="rounded-[4px] border px-3 py-1.5 font-mono text-xs font-medium cursor-pointer transition-colors"
                    style={
                      browsers.includes(b)
                        ? { borderColor: 'var(--cyan)', background: 'color-mix(in srgb, var(--cyan) 12%, var(--pane-solid))', color: 'var(--ink)' }
                        : { borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }
                    }
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-3 border-t border-[var(--hair)]">
              <button type="button" className="btn-secondary flex-1" onClick={onClose}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={!name.trim() || provision.isPending}
                onClick={() => provision.mutate()}
                className="btn-primary flex-1"
              >
                {provision.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Gerar Comando de Conexão</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="rounded-[4px] border p-3 space-y-1.5"
              style={{
                borderColor: 'color-mix(in srgb, var(--emerald) 40%, var(--hair))',
                background: 'color-mix(in srgb, var(--emerald) 10%, var(--pane-solid))',
              }}
            >
              <p className="font-mono text-xs font-semibold" style={{ color: 'var(--emerald)' }}>
                Token do Agente (exibido apenas uma vez):
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-xs">{result.token}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(result.token);
                    setCopiedToken(true);
                    setTimeout(() => setCopiedToken(false), 1800);
                  }}
                  className="btn-ghost p-1"
                >
                  {copiedToken ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--emerald)' }} /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {hostType !== 'kiri' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCmdTab('primary')}
                  className="rounded-[4px] border px-3 py-1 font-mono text-xs font-semibold cursor-pointer"
                  style={
                    cmdTab === 'primary'
                      ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                      : { borderColor: 'var(--hair)', color: 'var(--muted-2)' }
                  }
                >
                  {hostType === 'docker' ? 'Docker Run' : hostType === 'vps' ? 'Script Bash' : 'Bash'}
                </button>
                <button
                  type="button"
                  onClick={() => setCmdTab('secondary')}
                  className="rounded-[4px] border px-3 py-1 font-mono text-xs font-semibold cursor-pointer"
                  style={
                    cmdTab === 'secondary'
                      ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                      : { borderColor: 'var(--hair)', color: 'var(--muted-2)' }
                  }
                >
                  {hostType === 'docker' ? 'Docker Compose' : hostType === 'vps' ? 'Systemd Service' : 'PowerShell'}
                </button>
              </div>
            )}

            <CodeViewer code={commandText} filename={`install-${hostType}.sh`} maxHeight="260px" />

            <button type="button" onClick={onClose} className="btn-primary w-full">
              Concluir
            </button>
          </div>
        )}
      </div>
    </TechnicalDialog>
  );
}
