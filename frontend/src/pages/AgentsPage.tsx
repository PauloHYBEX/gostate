import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { agentsApi } from '../lib/api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { formatDate } from '../lib/utils';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  Loader2,
  Plus,
  Server,
  Terminal,
  Wifi,
  X,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { agentsFeatureApi } from '../features/agents/api';
import CodeViewer from '../features/shared/CodeViewer';

function timeSince(d: string | null | undefined) {
  if (!d) return null;
  const normalized = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
  const diff = Math.round((Date.now() - new Date(normalized).getTime()) / 1000);
  if (diff < 60) return `${diff}s atrás`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min atrás`;
  return `${Math.floor(diff / 3600)}h atrás`;
}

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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);

  const { data, isLoading } = useQuery({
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

  const agents: any[] = data?.data?.agents || [];
  const onlineCount = agents.filter((a) => a.status === 'online').length;
  const busyCount = agents.filter((a) => a.status === 'busy').length;
  const offlineCount = agents.filter((a) => a.status === 'offline').length;
  const totalSlots = agents.reduce((sum, a) => sum + (a.status !== 'offline' ? Number(a.max_concurrent || 1) : 0), 0);
  const activeSlots = agents.reduce((sum, a) => sum + Number(a.active_slots || 0), 0);

  return (
    <div className="page-shell-wide space-y-6">
      <div className="page-header">
        <div className="min-w-0">
          <h1 className="text-[var(--text)]">Agentes de Execução</h1>
          <p className="text-sm mt-0.5 text-[var(--text-muted)]">
            {onlineCount} online · {busyCount} ocupados · {offlineCount} offline · Capacidade ativa: {activeSlots}/{totalSlots} slots
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={() => setShowWizard(true)} className="btn-primary">
            <Plus className="w-4 h-4" />
            <span>Conectar Agente / VPS</span>
          </button>
          <a
            href="http://localhost:4001/agents"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary text-xs"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>Admin Fleet</span>
          </a>
        </div>
      </div>

      {/* Fleet Capacity Strip */}
      {agents.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card p-3.5">
            <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Agentes Online</p>
            <p className="text-2xl font-bold font-mono text-[var(--success)] mt-1 tabular-nums">{onlineCount + busyCount}</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Slots em Uso</p>
            <p className="text-2xl font-bold font-mono text-[var(--primary)] mt-1 tabular-nums">
              {activeSlots} / {totalSlots}
            </p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Slots Livres</p>
            <p className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">
              {Math.max(0, totalSlots - activeSlots)}
            </p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Drenando</p>
            <p className="text-2xl font-bold font-mono text-[var(--warning)] mt-1 tabular-nums">
              {agents.filter((a) => Boolean(a.draining)).length}
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : agents.length === 0 ? (
        <div className="card p-10 flex flex-col items-center text-center max-w-lg mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 flex items-center justify-center">
            <Server className="w-7 h-7 text-[var(--primary)]" />
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-base text-[var(--text)]">Nenhum agente registrado</p>
            <p className="text-sm text-[var(--text-muted)]">
              Conecte um agente local (Kiri/Node), container Docker ou VPS Linux para executar testes em paralelo.
            </p>
          </div>
          <button type="button" onClick={() => setShowWizard(true)} className="btn-primary">
            <Plus className="w-4 h-4" /> Conectar Novo Agente
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {agents.map((agent) => {
            const caps = parseJsonSafe<any>(agent.capabilities, {});
            const sys = parseJsonSafe<any>(agent.system_metrics, {});
            const browsers: string[] = caps.browsers || ['chromium'];
            const maxConcurrent = Number(agent.max_concurrent ?? caps.max_concurrent ?? 1);
            const active = Number(agent.active_slots ?? 0);
            const draining = Boolean(agent.draining);
            const pct = maxConcurrent > 0 ? Math.min(100, Math.round((active / maxConcurrent) * 100)) : 0;
            const isOnline = agent.status === 'online' || agent.status === 'busy';

            return (
              <article key={agent.id} className="card p-4 space-y-3.5 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
                        agent.status === 'busy'
                          ? 'bg-amber-500/10 border-amber-500/30 text-[var(--warning)]'
                          : isOnline
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-[var(--success)]'
                            : 'bg-[var(--surface-2)] border-[var(--border)] text-[var(--text-muted)]'
                      }`}
                    >
                      {agent.status === 'busy' ? <Activity className="w-5 h-5" /> : <Server className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-[var(--text)] truncate">{agent.name}</h2>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            agent.status === 'busy'
                              ? 'text-[var(--warning)]'
                              : isOnline
                                ? 'text-[var(--success)]'
                                : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <Wifi className="w-3 h-3" />
                          {agent.status === 'busy' ? 'Ocupado' : isOnline ? 'Online' : 'Offline'}
                        </span>
                        <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                          {agent.host_type || 'docker'}
                        </span>
                        {draining && (
                          <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                            Draining
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slot Capacity Bar */}
                <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)] font-medium">Capacidade de Slots</span>
                    <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                      {active} / {maxConcurrent} simultâneos
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full overflow-hidden bg-[var(--surface-3)]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct >= 90 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {(sys.memoryMb || sys.platform || sys.queuedCount != null) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono text-[var(--text-muted)]">
                      <Cpu className="w-3 h-3" />
                      {sys.platform && <span>{sys.platform}</span>}
                      {sys.memoryMb && <span>· {sys.memoryMb} MB RAM</span>}
                      {sys.queuedCount != null && <span>· Fila local: {sys.queuedCount}</span>}
                    </div>
                  )}
                </div>

                {/* Browsers & Metadata */}
                <div className="flex flex-wrap gap-1.5">
                  {browsers.map((b) => (
                    <span
                      key={b}
                      className="text-[11px] px-2 py-0.5 rounded border border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400 font-mono"
                    >
                      {b}
                    </span>
                  ))}
                </div>

                <div className="mt-auto pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="truncate">
                    {agent.last_heartbeat ? `${timeSince(agent.last_heartbeat)} · ${formatDate(agent.last_heartbeat)}` : 'Nunca conectado'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyId(agent.id)}
                    className="inline-flex items-center gap-1 font-mono hover:text-[var(--text)] cursor-pointer shrink-0"
                    title="Copiar ID do agente"
                  >
                    {copiedId === agent.id ? <CheckCircle2 className="w-3 h-3 text-[var(--success)]" /> : <Copy className="w-3 h-3" />}
                    #{agent.id.slice(0, 8)}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showWizard && (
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
  const [result, setResult] = useState<any | null>(null);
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
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao provisionar agente'),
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Wizard de conexão de agente"
        className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-5 h-5 text-[var(--primary)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Conectar Novo Agente / VPS</h2>
              <p className="text-xs text-[var(--text-muted)]">Gere credenciais e comandos prontos para Kiri, Docker, VPS Linux ou Node.js.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        {!result ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-[var(--text-muted)]">
                Nome do Agente *
                <input
                  className="input mt-1"
                  placeholder="Ex.: worker-vps-sp-01"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <label className="block text-xs font-medium text-[var(--text-muted)]">
                Slots Paralelos (`max_concurrent`)
                <input
                  type="number"
                  min={1}
                  max={20}
                  className="input mt-1 font-mono"
                  value={maxConcurrent}
                  onChange={(e) => setMaxConcurrent(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-muted)]">Ambiente de Hospedagem</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'docker', label: 'Docker' },
                  { id: 'kiri', label: 'Kiri (Windows)' },
                  { id: 'vps', label: 'VPS Linux' },
                  { id: 'node', label: 'Node.js Nativo' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHostType(opt.id as any)}
                    className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                      hostType === opt.id
                        ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-muted)]">Browsers Suportados</span>
              <div className="flex flex-wrap gap-2">
                {['chromium', 'firefox', 'webkit'].map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => toggleBrowser(b)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      browsers.includes(b)
                        ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-[var(--border)]">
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
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-[var(--success)]">
                Token do Agente (exibido apenas uma vez):
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-xs text-[var(--text)]">{result.token}</code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(result.token);
                    setCopiedToken(true);
                    setTimeout(() => setCopiedToken(false), 1800);
                  }}
                  className="btn-ghost p-1"
                >
                  {copiedToken ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {hostType !== 'kiri' && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCmdTab('primary')}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer ${
                    cmdTab === 'primary'
                      ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                      : 'border-[var(--border)] text-[var(--text-muted)]'
                  }`}
                >
                  {hostType === 'docker' ? 'Docker Run' : hostType === 'vps' ? 'Script Bash' : 'Bash'}
                </button>
                <button
                  type="button"
                  onClick={() => setCmdTab('secondary')}
                  className={`rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer ${
                    cmdTab === 'secondary'
                      ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                      : 'border-[var(--border)] text-[var(--text-muted)]'
                  }`}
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
    </div>
  );
}
