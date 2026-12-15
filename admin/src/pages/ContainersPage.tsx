import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Layers,
  Hammer,
  Play,
  Square,
  RotateCw,
  Trash2,
  Plus,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
  Clock,
  Cpu,
  HardDrive,
} from 'lucide-react';
import {
  containersApi,
  ManagedContainerInfo,
  ContainerImageInfo,
  EphemeralTemplate,
  EphemeralRunRecord,
} from '../api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { ToastBanner, ToastState } from '../components/Toast';

type ContainerTab = 'containers' | 'images' | 'templates' | 'ephemeral';

function formatBytes(bytes: number | undefined | null): string {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(d: string | number | null | undefined): string {
  if (d === null || d === undefined || d === '') return '—';
  try {
    let date: Date;
    if (typeof d === 'number') {
      date = new Date(d < 1e12 ? d * 1000 : d);
    } else if (/^\d+$/.test(d.trim())) {
      const n = Number(d.trim());
      date = new Date(n < 1e12 ? n * 1000 : n);
    } else {
      const normalized = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
      date = new Date(normalized);
    }
    if (Number.isNaN(date.getTime())) return String(d);
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    return String(d);
  }
}

function parseEnvLines(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  return out;
}

function parsePackages(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function SpawnContainerModal({
  templates,
  images,
  onClose,
  onSuccess,
  onError,
}: {
  templates: EphemeralTemplate[];
  images: ContainerImageInfo[];
  onClose: () => void;
  onSuccess: () => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [image, setImage] = useState('gostate-agent:local');
  const [memoryMb, setMemoryMb] = useState(512);
  const [ttlSeconds, setTtlSeconds] = useState(600);
  const [envText, setEnvText] = useState('');

  const availableTags = useMemo(() => {
    const tags = new Set<string>(['gostate-agent:local', 'node:20-slim', 'node:22-slim']);
    for (const img of images) {
      for (const t of img.tags || []) tags.add(t);
    }
    return Array.from(tags);
  }, [images]);

  const spawn = useMutation({
    mutationFn: () =>
      containersApi.spawn({
        name: name.trim() || undefined,
        template_id: templateId || undefined,
        image: templateId ? undefined : image.trim() || undefined,
        memory_mb: memoryMb,
        ttl_seconds: ttlSeconds,
        env: envText.trim() ? parseEnvLines(envText) : undefined,
      }),
    onSuccess: () => {
      onSuccess();
      onClose();
    },
    onError: (err: any) => {
      onError(err?.response?.data?.error || 'Erro ao iniciar container.');
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="spawn-container-title"
        className="card w-full max-w-lg p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Orquestração Kiri / Docker</span>
            <h2 id="spawn-container-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              Iniciar Novo Container
            </h2>
          </div>
          <button type="button" className="btn-ghost !p-1.5" onClick={onClose} aria-label="Fechar modal">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="spawn-name" className="field-label mb-1">
              Nome do container (opcional)
            </label>
            <input
              id="spawn-name"
              className="input font-mono text-xs"
              placeholder="gostate-runner-custom"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="spawn-template" className="field-label mb-1">
              Template Efêmero (opcional)
            </label>
            <select
              id="spawn-template"
              className="input"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              <option value="">Configuração manual por imagem</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.base_image} · {t.memory_mb} MB)
                </option>
              ))}
            </select>
          </div>

          {!templateId && (
            <div className="sm:col-span-2">
              <label htmlFor="spawn-image" className="field-label mb-1">
                Imagem Docker
              </label>
              <input
                id="spawn-image"
                list="spawn-image-tags"
                className="input font-mono text-xs"
                value={image}
                onChange={(e) => setImage(e.target.value)}
              />
              <datalist id="spawn-image-tags">
                {availableTags.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          )}

          <div>
            <label htmlFor="spawn-mem" className="field-label mb-1">
              Limite de RAM (MB)
            </label>
            <input
              id="spawn-mem"
              type="number"
              min={128}
              max={8192}
              step={128}
              className="input font-mono tabular-nums"
              value={memoryMb}
              onChange={(e) => setMemoryMb(Math.max(128, Number(e.target.value) || 512))}
            />
          </div>

          <div>
            <label htmlFor="spawn-ttl" className="field-label mb-1">
              TTL máximo (segundos)
            </label>
            <input
              id="spawn-ttl"
              type="number"
              min={30}
              max={86400}
              className="input font-mono tabular-nums"
              value={ttlSeconds}
              onChange={(e) => setTtlSeconds(Math.max(30, Number(e.target.value) || 600))}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="spawn-env" className="field-label mb-1">
              Variáveis de ambiente (CHAVE=valor, uma por linha)
            </label>
            <textarea
              id="spawn-env"
              rows={3}
              className="input font-mono text-xs"
              placeholder={'NODE_ENV=production\nLOG_LEVEL=info'}
              value={envText}
              onChange={(e) => setEnvText(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={spawn.isPending}
            onClick={() => spawn.mutate()}
          >
            {spawn.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Iniciar container</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ContainersPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<ContainerTab>('containers');
  const [spawnOpen, setSpawnOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<ManagedContainerInfo | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Custom image builder form
  const [buildBase, setBuildBase] = useState('node:20-slim');
  const [buildTag, setBuildTag] = useState('gostate-custom:latest');
  const [buildPackages, setBuildPackages] = useState('');
  const [buildEnv, setBuildEnv] = useState('');
  const [buildLogs, setBuildLogs] = useState<string[] | null>(null);

  // Template form
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplBase, setTplBase] = useState('gostate-agent:local');
  const [tplPackages, setTplPackages] = useState('');
  const [tplMemory, setTplMemory] = useState(1024);
  const [tplTtl, setTplTtl] = useState(300);

  const notify = (message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  };

  const { data: runtimeRes } = useQuery({
    queryKey: ['admin-containers-runtime'],
    queryFn: () => containersApi.getRuntimeStatus(),
  });

  const {
    data: containersRes,
    isLoading: containersLoading,
    refetch: refetchContainers,
  } = useQuery({
    queryKey: ['admin-containers'],
    queryFn: () => containersApi.list(),
  });

  const { data: imagesRes, isLoading: imagesLoading } = useQuery({
    queryKey: ['admin-containers-images'],
    queryFn: () => containersApi.listImages(),
  });

  const { data: templatesRes, isLoading: templatesLoading } = useQuery({
    queryKey: ['admin-containers-templates'],
    queryFn: () => containersApi.listTemplates(),
  });

  useThrottledQueryInvalidation(
    ['container:update', 'ephemeral:update', 'pulse:update'],
    [
      ['admin-containers'],
      ['admin-containers-runtime'],
      ['admin-containers-images'],
      ['admin-containers-templates'],
    ],
    800
  );

  const runtime = runtimeRes?.data;
  const containers: ManagedContainerInfo[] = containersRes?.data?.containers || [];
  const ephemeralRuns: EphemeralRunRecord[] = containersRes?.data?.ephemeral_runs || [];
  const images: ContainerImageInfo[] = imagesRes?.data?.images || [];
  const templates: EphemeralTemplate[] = templatesRes?.data?.templates || [];
  const baseImages = runtime?.allowlistedBaseImages || [
    'gostate-agent:local',
    'node:20-slim',
    'node:22-slim',
    'nginx:alpine',
  ];

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['admin-containers'] });
    qc.invalidateQueries({ queryKey: ['admin-containers-runtime'] });
    qc.invalidateQueries({ queryKey: ['admin-containers-images'] });
    qc.invalidateQueries({ queryKey: ['admin-containers-templates'] });
    qc.invalidateQueries({ queryKey: ['admin-overview'] });
  };

  const containerAction = useMutation({
    mutationFn: async ({ id, op }: { id: string; op: 'restart' | 'stop' | 'remove' }) => {
      if (op === 'restart') return containersApi.restart(id);
      if (op === 'stop') return containersApi.stop(id);
      return containersApi.remove(id);
    },
    onSuccess: (_res, vars) => {
      invalidateAll();
      setConfirmRemove(null);
      const label =
        vars.op === 'restart' ? 'reiniciado' : vars.op === 'stop' ? 'parado' : 'removido';
      notify(`Container ${label} com sucesso.`, 'info');
    },
    onError: (err: any) => {
      setConfirmRemove(null);
      notify(err?.response?.data?.error || 'Erro ao operar container.', 'error');
    },
  });

  const buildImage = useMutation({
    mutationFn: () =>
      containersApi.buildCustomImage({
        base_image: buildBase,
        tag: buildTag.trim(),
        npm_packages: parsePackages(buildPackages),
        env: buildEnv.trim() ? parseEnvLines(buildEnv) : undefined,
      }),
    onSuccess: (res) => {
      setBuildLogs(res.data.logs || []);
      invalidateAll();
      notify(`Imagem ${res.data.imageTag} construída com sucesso.`);
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Falha ao construir imagem customizada.', 'error');
    },
  });

  const createTemplate = useMutation({
    mutationFn: () =>
      containersApi.createTemplate({
        name: tplName.trim(),
        description: tplDesc.trim() || undefined,
        base_image: tplBase,
        npm_packages: parsePackages(tplPackages),
        memory_mb: tplMemory,
        ttl_seconds: tplTtl,
      }),
    onSuccess: () => {
      setTplName('');
      setTplDesc('');
      setTplPackages('');
      invalidateAll();
      notify('Template efêmero criado.');
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Erro ao criar template efêmero.', 'error');
    },
  });

  const deleteTemplate = useMutation({
    mutationFn: (id: string) => containersApi.deleteTemplate(id),
    onSuccess: () => {
      invalidateAll();
      notify('Template removido.', 'info');
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Erro ao remover template.', 'error');
    },
  });

  const tabs: { id: ContainerTab; label: string; count?: number }[] = [
    { id: 'containers', label: 'Containers Gerenciados', count: containers.length },
    { id: 'images', label: 'Imagens & Build Customizado', count: images.length },
    { id: 'templates', label: 'Templates Efêmeros', count: templates.length },
    { id: 'ephemeral', label: 'Execuções Efêmeras', count: ephemeralRuns.length },
  ];

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

      {spawnOpen && (
        <SpawnContainerModal
          templates={templates}
          images={images}
          onClose={() => setSpawnOpen(false)}
          onSuccess={() => {
            invalidateAll();
            notify('Container iniciado com sucesso.');
          }}
          onError={(msg) => notify(msg, 'error')}
        />
      )}

      {confirmRemove && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setConfirmRemove(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-container-title"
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
                <h2 id="remove-container-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
                  Remover container gerenciado
                </h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                  Deseja forçar a remoção do container{' '}
                  <strong className="font-mono" style={{ color: 'var(--text)' }}>
                    {confirmRemove.name}
                  </strong>
                  ? Volumes anônimos associados serão descartados.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirmRemove(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={containerAction.isPending}
                onClick={() => containerAction.mutate({ id: confirmRemove.dockerId, op: 'remove' })}
              >
                {containerAction.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Remover container</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Runtime Kiri / Docker</span>
          <h1 className="mt-1 flex items-center gap-2.5">
            <Box className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Containers, Imagens & Efêmeros</span>
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Gerencie containers isolados, construa imagens customizadas e acompanhe execuções efêmeras autodestrutivas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary !min-h-9 text-xs" onClick={invalidateAll}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!runtime?.available}
            onClick={() => setSpawnOpen(true)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Iniciar Container</span>
          </button>
        </div>
      </header>

      {/* Runtime Status Banner */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="status-pill" data-tone={runtime?.available ? 'success' : 'warning'}>
              {runtime?.available ? 'Engine Conectada' : 'Engine Indisponível'}
            </span>
            <div className="text-xs">
              <span className="font-mono" style={{ color: 'var(--text)' }}>
                {runtime?.socketPath || '/var/run/docker.sock'}
              </span>
              {runtime?.engineVersion && (
                <span className="ml-2" style={{ color: 'var(--text-muted)' }}>
                  v{runtime.engineVersion}
                </span>
              )}
              {runtime?.network && (
                <span className="ml-2 font-mono" style={{ color: 'var(--text-muted)' }}>
                  · rede {runtime.network}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            <span>
              Gerenciados: <strong style={{ color: 'var(--text)' }}>{runtime?.managedCount ?? 0}</strong>
            </span>
            <span>
              Efêmeros ativos: <strong style={{ color: 'var(--primary)' }}>{runtime?.activeEphemeralCount ?? 0}</strong>
            </span>
          </div>
        </div>
        {runtime && !runtime.available && runtime.error && (
          <p className="mt-2 text-xs" style={{ color: 'var(--warning)' }}>
            {runtime.error}
          </p>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b pb-3" style={{ borderColor: 'var(--border)' }}>
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors"
              style={
                active
                  ? { background: 'var(--action)', color: '#ffffff' }
                  : { background: 'var(--surface-1)', color: 'var(--text-muted)', border: '1px solid var(--border)' }
              }
            >
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span
                  className="rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
                  style={
                    active
                      ? { background: 'rgba(255,255,255,0.2)', color: '#ffffff' }
                      : { background: 'var(--surface-2)', color: 'var(--text-muted)' }
                  }
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Managed Containers */}
      {tab === 'containers' && (
        <section className="space-y-3">
          {containersLoading ? (
            <div className="card flex items-center justify-center gap-2 py-12 text-sm" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>Consultando containers no runtime...</span>
            </div>
          ) : containers.length === 0 ? (
            <div className="card p-10 text-center space-y-2">
              <Box className="mx-auto h-9 w-9" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
              <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Nenhum container gerenciado ativo
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Containers criados pelo goState ou execuções efêmeras aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {containers.map((c) => {
                const running = c.state === 'running';
                return (
                  <article key={c.dockerId} className="card p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-mono text-sm font-semibold" style={{ color: 'var(--text)' }}>
                            {c.name}
                          </h2>
                          {c.ephemeral && (
                            <span className="status-pill" data-tone="primary">
                              Efêmero
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                          {c.image} · {c.dockerId.slice(0, 12)}
                        </p>
                      </div>
                      <span className="status-pill" data-tone={running ? 'success' : 'neutral'}>
                        {c.state}
                      </span>
                    </div>

                    <div className="card-muted p-3 text-xs space-y-1">
                      <div className="flex justify-between gap-2">
                        <span style={{ color: 'var(--text-muted)' }}>Status</span>
                        <span className="font-mono" style={{ color: 'var(--text)' }}>{c.status}</span>
                      </div>
                      {c.execId && (
                        <div className="flex justify-between gap-2">
                          <span style={{ color: 'var(--text-muted)' }}>Execução alvo</span>
                          <span className="font-mono" style={{ color: 'var(--primary)' }}>#{c.execId.slice(0, 8)}</span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span style={{ color: 'var(--text-muted)' }}>Criado em</span>
                        <span className="font-mono tabular-nums" style={{ color: 'var(--text)' }}>{formatDate(c.created)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        className="btn-secondary !min-h-8 !px-3 text-xs"
                        disabled={containerAction.isPending}
                        onClick={() => containerAction.mutate({ id: c.dockerId, op: 'restart' })}
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reiniciar</span>
                      </button>
                      {running && (
                        <button
                          type="button"
                          className="btn-secondary !min-h-8 !px-3 text-xs"
                          disabled={containerAction.isPending}
                          onClick={() => containerAction.mutate({ id: c.dockerId, op: 'stop' })}
                        >
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Parar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-danger !min-h-8 !px-3 text-xs"
                        disabled={containerAction.isPending}
                        onClick={() => setConfirmRemove(c)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remover</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Images & Custom Build */}
      {tab === 'images' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            className="card p-5 space-y-4 lg:col-span-1"
            onSubmit={(e) => {
              e.preventDefault();
              buildImage.mutate();
            }}
          >
            <div className="flex items-center gap-2">
              <Hammer className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Construir Imagem Customizada
              </h2>
            </div>

            <div>
              <label htmlFor="build-base" className="field-label mb-1">
                Imagem base permitida
              </label>
              <select
                id="build-base"
                className="input font-mono text-xs"
                value={buildBase}
                onChange={(e) => setBuildBase(e.target.value)}
              >
                {baseImages.map((img) => (
                  <option key={img} value={img}>
                    {img}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="build-tag" className="field-label mb-1">
                Tag da nova imagem
              </label>
              <input
                id="build-tag"
                className="input font-mono text-xs"
                value={buildTag}
                onChange={(e) => setBuildTag(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="build-pkgs" className="field-label mb-1">
                Pacotes npm extras (opcional)
              </label>
              <p className="field-hint mb-1">Separados por vírgula ou espaço (ex: axios, zod).</p>
              <input
                id="build-pkgs"
                className="input font-mono text-xs"
                placeholder="axios, dayjs"
                value={buildPackages}
                onChange={(e) => setBuildPackages(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="build-env" className="field-label mb-1">
                Variáveis padrão (CHAVE=valor)
              </label>
              <textarea
                id="build-env"
                rows={3}
                className="input font-mono text-xs"
                placeholder="NODE_ENV=production"
                value={buildEnv}
                onChange={(e) => setBuildEnv(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={!runtime?.available || !buildTag.trim() || buildImage.isPending}
            >
              {buildImage.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Hammer className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{buildImage.isPending ? 'Construindo...' : 'Executar Build'}</span>
            </button>

            {buildLogs && buildLogs.length > 0 && (
              <pre className="code-block max-h-48 overflow-auto p-3 text-[11px] leading-relaxed">
                {buildLogs.join('\n')}
              </pre>
            )}
          </form>

          <div className="table-shell lg:col-span-2">
            <div className="border-b px-4 py-3 flex items-center justify-between" style={{ borderColor: 'var(--border)' }}>
              <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Imagens Locais Disponíveis
              </span>
              <HardDrive className="h-4 w-4" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr>
                    <th className="table-th">Tags</th>
                    <th className="table-th">ID</th>
                    <th className="table-th">Tamanho</th>
                    <th className="table-th">Criada em</th>
                  </tr>
                </thead>
                <tbody>
                  {imagesLoading ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                        Carregando imagens...
                      </td>
                    </tr>
                  ) : images.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                        Nenhuma imagem retornada pelo runtime.
                      </td>
                    </tr>
                  ) : (
                    images.map((img) => (
                      <tr key={img.id} className="table-row">
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(img.tags?.length ? img.tags : ['<none>']).map((t) => (
                              <span key={t} className="status-pill font-mono text-[11px]" data-tone="primary">
                                {t}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                          {img.id.replace('sha256:', '').slice(0, 12)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text)' }}>
                          {formatBytes(img.sizeBytes)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatDate(img.created)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Ephemeral Templates */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            className="card p-5 space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              createTemplate.mutate();
            }}
          >
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Novo Template Efêmero
              </h2>
            </div>

            <div>
              <label htmlFor="tpl-name" className="field-label mb-1">
                Nome do template
              </label>
              <input
                id="tpl-name"
                className="input"
                placeholder="Ex: Runner Playwright 1GB"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                required
              />
            </div>

            <div>
              <label htmlFor="tpl-desc" className="field-label mb-1">
                Descrição (opcional)
              </label>
              <input
                id="tpl-desc"
                className="input"
                placeholder="Isolamento limpo por execução"
                value={tplDesc}
                onChange={(e) => setTplDesc(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="tpl-base" className="field-label mb-1">
                Imagem base
              </label>
              <select
                id="tpl-base"
                className="input font-mono text-xs"
                value={tplBase}
                onChange={(e) => setTplBase(e.target.value)}
              >
                {baseImages.map((img) => (
                  <option key={img} value={img}>
                    {img}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tpl-mem" className="field-label mb-1">
                  RAM (MB)
                </label>
                <input
                  id="tpl-mem"
                  type="number"
                  min={256}
                  max={8192}
                  step={128}
                  className="input font-mono tabular-nums"
                  value={tplMemory}
                  onChange={(e) => setTplMemory(Math.max(256, Number(e.target.value) || 512))}
                />
              </div>
              <div>
                <label htmlFor="tpl-ttl" className="field-label mb-1">
                  TTL (seg)
                </label>
                <input
                  id="tpl-ttl"
                  type="number"
                  min={30}
                  max={3600}
                  className="input font-mono tabular-nums"
                  value={tplTtl}
                  onChange={(e) => setTplTtl(Math.max(30, Number(e.target.value) || 300))}
                />
              </div>
            </div>

            <div>
              <label htmlFor="tpl-pkgs" className="field-label mb-1">
                Pacotes npm (opcional)
              </label>
              <input
                id="tpl-pkgs"
                className="input font-mono text-xs"
                placeholder="axios, zod"
                value={tplPackages}
                onChange={(e) => setTplPackages(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={!tplName.trim() || createTemplate.isPending}
            >
              {createTemplate.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Salvar Template</span>
            </button>
          </form>

          <div className="space-y-3 lg:col-span-2">
            {templatesLoading ? (
              <div className="card flex items-center justify-center gap-2 py-12 text-xs" style={{ color: 'var(--text-muted)' }}>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Carregando templates...</span>
              </div>
            ) : templates.length === 0 ? (
              <div className="card p-10 text-center space-y-2">
                <Layers className="mx-auto h-9 w-9" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  Nenhum template cadastrado
                </p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Crie templates reutilizáveis para padronizar memória, TTL e imagem de execuções efêmeras.
                </p>
              </div>
            ) : (
              templates.map((t) => (
                <div key={t.id} className="card flex flex-wrap items-center justify-between gap-4 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                        {t.name}
                      </span>
                      <span className="status-pill font-mono text-[11px]" data-tone="primary">
                        {t.base_image}
                      </span>
                    </div>
                    {t.description && (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {t.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <span className="flex items-center gap-1">
                        <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.memory_mb} MB</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>TTL {t.ttl_seconds}s</span>
                      </span>
                      {t.npm_packages?.length > 0 && (
                        <span className="font-mono">npm: {t.npm_packages.join(', ')}</span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost !p-2 hover:!text-[var(--error)]"
                    aria-label={`Excluir template ${t.name}`}
                    onClick={() => deleteTemplate.mutate(t.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Ephemeral Runs History */}
      {tab === 'ephemeral' && (
        <div className="table-shell">
          <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--border)' }}>
            <div>
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Ciclo de Vida de Execuções Efêmeras
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Containers provisionados sob demanda e autodestruídos ao finalizar ou expirar TTL.
              </p>
            </div>
            <button type="button" className="btn-ghost !px-2.5 text-xs" onClick={() => refetchContainers()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Atualizar</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-sm">
              <thead>
                <tr>
                  <th className="table-th">Container</th>
                  <th className="table-th">Imagem</th>
                  <th className="table-th">Execução</th>
                  <th className="table-th">Estado</th>
                  <th className="table-th">Iniciado</th>
                  <th className="table-th">Destruído</th>
                  <th className="table-th">Motivo</th>
                </tr>
              </thead>
              <tbody>
                {ephemeralRuns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      Nenhuma execução efêmera registrada ainda.
                    </td>
                  </tr>
                ) : (
                  ephemeralRuns.map((r) => {
                    const tone =
                      r.status === 'destroyed'
                        ? 'neutral'
                        : r.status === 'running'
                          ? 'success'
                          : r.status === 'error'
                            ? 'error'
                            : 'primary';
                    return (
                      <tr key={r.id} className="table-row">
                        <td className="px-4 py-3">
                          <p className="font-mono text-xs font-semibold" style={{ color: 'var(--text)' }}>
                            {r.name}
                          </p>
                          {r.container_docker_id && (
                            <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {r.container_docker_id.slice(0, 12)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                          {r.image_tag}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--primary)' }}>
                          {r.execution_id ? `#${r.execution_id.slice(0, 8)}` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className="status-pill font-mono" data-tone={tone}>
                            {r.status === 'destroyed' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                            <span>{r.status}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatDate(r.started_at)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          {formatDate(r.destroyed_at)}
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {r.destroy_reason || '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
