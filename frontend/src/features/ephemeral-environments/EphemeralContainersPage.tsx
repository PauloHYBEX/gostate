import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  Container,
  Cpu,
  ExternalLink,
  Hammer,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Square,
  Trash2,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useThrottledQueryInvalidation } from '../../lib/socket';
import { extractApiError, formatDate, formatBytes } from '@shared/formatters';
import { containersFeatureApi } from './containersApi';

const ALLOWLISTED_BASES = [
  'gostate-agent:local',
  'node:20-slim',
  'node:22-slim',
  'nginx:alpine',
];

export default function EphemeralContainersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canAccessContainers = user?.role === 'admin' || user?.role === 'tester';

  const [tab, setTab] = useState<'containers' | 'images' | 'templates' | 'history'>('containers');
  const [confirmDestroy, setConfirmDestroy] = useState<{ id: string; name: string } | null>(null);

  // Image builder state
  const [buildBaseImage, setBuildBaseImage] = useState(ALLOWLISTED_BASES[0]);
  const [buildTag, setBuildTag] = useState('gostate-custom:qa-v1');
  const [buildPackages, setBuildPackages] = useState('axios, zod');
  const [buildEnvText, setBuildEnvText] = useState('{"NODE_ENV":"test"}');

  // Spawn container state
  const [spawnName, setSpawnName] = useState('');
  const [spawnImage, setSpawnImage] = useState('gostate-agent:local');
  const [spawnMem, setSpawnMem] = useState(1024);
  const [spawnTtl, setSpawnTtl] = useState(300);

  // Template state
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplImage, setTplImage] = useState('gostate-agent:local');
  const [tplMem, setTplMem] = useState(1024);
  const [tplTtl, setTplTtl] = useState(300);

  const runtimeQuery = useQuery({
    queryKey: ['containers-runtime'],
    queryFn: async () => (await containersFeatureApi.runtimeStatus()).data,
    enabled: canAccessContainers,
    retry: false,
  });

  const containersQuery = useQuery({
    queryKey: ['containers-list'],
    queryFn: async () => (await containersFeatureApi.listContainers()).data,
    enabled: canAccessContainers,
    retry: false,
  });

  const imagesQuery = useQuery({
    queryKey: ['containers-images'],
    queryFn: async () => (await containersFeatureApi.listImages()).data.images || [],
    enabled: canAccessContainers && (tab === 'images' || tab === 'containers'),
    retry: false,
  });

  const templatesQuery = useQuery({
    queryKey: ['containers-templates'],
    queryFn: async () => (await containersFeatureApi.listTemplates()).data.templates || [],
    enabled: canAccessContainers && tab === 'templates',
    retry: false,
  });

  useThrottledQueryInvalidation(
    ['container:update', 'ephemeral:update'],
    [['containers-list'], ['containers-runtime'], ['containers-images']],
    800
  );

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['containers-runtime'] });
    qc.invalidateQueries({ queryKey: ['containers-list'] });
    qc.invalidateQueries({ queryKey: ['containers-images'] });
    qc.invalidateQueries({ queryKey: ['containers-templates'] });
  };

  const buildImageMutation = useMutation({
    mutationFn: () => {
      let env: Record<string, string> = {};
      try {
        env = JSON.parse(buildEnvText || '{}');
      } catch {
        throw new Error('JSON de variáveis inválido');
      }
      const pkgs = buildPackages
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return containersFeatureApi.buildCustomImage({
        base_image: buildBaseImage,
        tag: buildTag.trim(),
        npm_packages: pkgs,
        env,
      });
    },
    onSuccess: (res) => {
      toast.success(`Imagem ${res.data.imageTag} compilada com sucesso`);
      qc.invalidateQueries({ queryKey: ['containers-images'] });
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro ao construir imagem')),
  });

  const spawnMutation = useMutation({
    mutationFn: () =>
      containersFeatureApi.spawnContainer({
        name: spawnName.trim() || undefined,
        image: spawnImage.trim(),
        memory_mb: spawnMem,
        ttl_seconds: spawnTtl,
      }),
    onSuccess: () => {
      toast.success('Container iniciado no runtime Kiri/Docker');
      setSpawnName('');
      qc.invalidateQueries({ queryKey: ['containers-list'] });
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro ao iniciar container')),
  });

  const containerActionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'restart' | 'stop' | 'destroy' }) => {
      if (action === 'restart') return containersFeatureApi.restartContainer(id);
      if (action === 'stop') return containersFeatureApi.stopContainer(id);
      return containersFeatureApi.destroyContainer(id);
    },
    onSuccess: (_, vars) => {
      toast.success(`Ação "${vars.action}" aplicada ao container`);
      qc.invalidateQueries({ queryKey: ['containers-list'] });
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro na operação do container')),
  });

  const createTemplateMutation = useMutation({
    mutationFn: () =>
      containersFeatureApi.createTemplate({
        name: tplName.trim(),
        description: tplDesc.trim() || undefined,
        base_image: tplImage,
        memory_mb: tplMem,
        ttl_seconds: tplTtl,
      }),
    onSuccess: () => {
      toast.success('Template efêmero salvo');
      setTplName('');
      setTplDesc('');
      qc.invalidateQueries({ queryKey: ['containers-templates'] });
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro ao criar template')),
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: (id: string) => containersFeatureApi.deleteTemplate(id),
    onSuccess: () => {
      toast.success('Template removido');
      qc.invalidateQueries({ queryKey: ['containers-templates'] });
    },
  });

  const runtime = runtimeQuery.data;
  const allowlistedBases = runtime?.allowlistedBaseImages?.length ? runtime.allowlistedBaseImages : ALLOWLISTED_BASES;
  const containers = containersQuery.data?.containers || [];
  const ephemeralRuns = containersQuery.data?.ephemeral_runs || [];
  const images = imagesQuery.data || [];
  const templates = templatesQuery.data || [];

  return (
    <div className="page-shell-wide space-y-6">
      <header className="page-header">
        <div className="min-w-0 space-y-1">
          <span className="oc-eyebrow">Infraestrutura &amp; Isolamento · Kiri / Docker Engine</span>
          <h1 className="text-[var(--text)]">Containers &amp; Efêmeros</h1>
          <p className="text-sm prose-copy text-[var(--text-muted)]">
            Gerencie containers isolados, construa imagens personalizadas e acompanhe execuções em containers auto-destrutivos.
          </p>
        </div>
        <button type="button" onClick={refreshAll} className="btn-secondary shrink-0">
          <RefreshCw className="w-4 h-4" />
          <span>Atualizar Runtime</span>
        </button>
      </header>

      {/* Runtime Telemetry Ribbon */}
      {(runtimeQuery.isError || containersQuery.isError) && (
        <div
          role="alert"
          className="oc-pane oc-alert-error"
          style={{ borderColor: 'var(--brand)', color: 'var(--brand)' }}
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível consultar o runtime de containers.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={refreshAll}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      )}

      <section aria-label="Status do runtime de containers" className="oc-ribbon">
        <div>
          <p className="oc-kicker">Docker / Kiri Engine</p>
          <div className="mt-1 flex items-center gap-2">
            {runtimeQuery.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
            ) : runtime?.available ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--success)]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[var(--warning)]" />
            )}
            <span className="font-mono text-sm font-bold text-[var(--text)]">
              {runtime?.available ? 'Conectado' : 'Indisponível'}
            </span>
          </div>
          <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
            {runtime?.engineVersion || runtime?.version ? `v${runtime?.engineVersion || runtime?.version}` : runtime?.error || runtime?.socketPath || 'docker.sock'}
          </p>
        </div>

        <div>
          <p className="oc-kicker">Containers Gerenciados</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--primary)]">
            {runtime?.managedCount ?? containers.length}
          </p>
        </div>

        <div>
          <p className="oc-kicker">Imagens Locais</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--text)]">{images.length}</p>
        </div>

        <div>
          <p className="oc-kicker">Efêmeros Ativos / Histórico</p>
          <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-[var(--success)]">
            {runtime?.activeEphemeralCount ?? 0} <span className="text-sm font-normal text-[var(--text-muted)]">/ {ephemeralRuns.length}</span>
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex overflow-x-auto gap-1 border-b border-[var(--border)]">
        {([
          { id: 'containers', label: `Containers (${containers.length})`, icon: Container },
          { id: 'images', label: `Imagens & Builder (${images.length})`, icon: Hammer },
          { id: 'templates', label: `Templates Efêmeros`, icon: Layers },
          { id: 'history', label: `Ciclo Efêmero (${ephemeralRuns.length})`, icon: Activity },
        ] as const).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--primary)] text-[var(--primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Active Managed Containers + Quick Spawn */}
      {tab === 'containers' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text)] flex items-center gap-2">
                <Plus className="w-4 h-4 text-[var(--primary)]" /> Subir Container Gerenciado
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <label className="block text-xs text-[var(--text-muted)]">
                  Nome (opcional)
                  <input
                    className="input mt-1 text-xs"
                    placeholder="gostate-worker-extra"
                    value={spawnName}
                    onChange={(e) => setSpawnName(e.target.value)}
                  />
                </label>
                <label className="block text-xs text-[var(--text-muted)] lg:col-span-2">
                  Imagem Docker (Allowlist)
                  <select
                    className="input mt-1 font-mono text-xs"
                    value={spawnImage}
                    onChange={(e) => setSpawnImage(e.target.value)}
                  >
                    {allowlistedBases.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs text-[var(--text-muted)]">
                  RAM (MB)
                  <input
                    type="number"
                    min={256}
                    max={8192}
                    className="input mt-1 font-mono text-xs"
                    value={spawnMem}
                    onChange={(e) => setSpawnMem(Number(e.target.value) || 1024)}
                  />
                </label>
                <button
                  type="button"
                  disabled={!spawnImage.trim() || spawnMutation.isPending}
                  onClick={() => spawnMutation.mutate()}
                  className="btn-primary text-xs w-full"
                >
                  {spawnMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  <span>Iniciar</span>
                </button>
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            {containersQuery.isPending ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" /> Consultando Docker Engine…
              </div>
            ) : containers.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Box className="w-9 h-9 mx-auto text-[var(--text-muted)]" />
                <p className="text-sm font-medium text-[var(--text)]">Nenhum container gerenciado ativo</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Containers efêmeros aparecem aqui enquanto executam e são destruídos automaticamente ao finalizar.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-left">
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Container</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Imagem</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Estado</th>
                      <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Modo</th>
                      {isAdmin && <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)] text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {containers.map((c) => (
                      <tr key={c.id} className="hover:bg-[var(--surface-2)]/50">
                        <td className="px-4 py-3 font-mono font-semibold text-[var(--text)]">{c.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">{c.image}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                            c.state === 'running'
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-[var(--success)]'
                              : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                          }`}>
                            {c.state} · {c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                          <div className="flex flex-col gap-0.5">
                            <span>{c.ephemeral ? 'Efêmero (1x)' : 'Persistente'}</span>
                            {c.execId && (
                              <button
                                type="button"
                                onClick={() => navigate(`/executions/${c.execId}`)}
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--primary)] hover:underline text-left"
                              >
                                <ExternalLink className="w-3 h-3" /> {c.execId.slice(0, 8)}
                              </button>
                            )}
                          </div>
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => containerActionMutation.mutate({ id: c.id, action: 'restart' })}
                                className="btn-ghost p-1.5"
                                title="Reiniciar"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => containerActionMutation.mutate({ id: c.id, action: 'stop' })}
                                className="btn-ghost p-1.5 text-[var(--warning)]"
                                title="Parar"
                              >
                                <Square className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDestroy({ id: c.id, name: c.name })}
                                className="btn-ghost p-1.5 text-[var(--error)]"
                                title="Destruir"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Images & Custom Image Builder */}
      {tab === 'images' && (
        <div className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]' : ''} gap-5 items-start`}>
          {isAdmin && (
          <section className="card p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Hammer className="w-4 h-4 text-[var(--primary)]" />
              <h2 className="text-sm font-bold text-[var(--text)]">Construtor de Imagem Personalizada</h2>
            </div>

            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Imagem Base (Allowlist segura)
              <select className="input mt-1 font-mono text-xs" value={buildBaseImage} onChange={(e) => setBuildBaseImage(e.target.value)}>
                {allowlistedBases.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Tag da Imagem Gerada *
              <input
                className="input mt-1 font-mono text-xs"
                value={buildTag}
                onChange={(e) => setBuildTag(e.target.value)}
                placeholder="gostate-custom:qa-v1"
              />
            </label>

            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Pacotes npm extras (separados por vírgula)
              <input
                className="input mt-1 font-mono text-xs"
                value={buildPackages}
                onChange={(e) => setBuildPackages(e.target.value)}
                placeholder="axios, zod, dayjs"
              />
            </label>

            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Variáveis de Ambiente JSON (`ENV`)
              <textarea
                rows={3}
                className="input mt-1 font-mono text-xs"
                value={buildEnvText}
                onChange={(e) => setBuildEnvText(e.target.value)}
                spellCheck={false}
              />
            </label>

            <button
              type="button"
              disabled={!buildTag.trim() || buildImageMutation.isPending}
              onClick={() => buildImageMutation.mutate()}
              className="btn-primary w-full"
            >
              {buildImageMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hammer className="w-4 h-4" />}
              <span>{buildImageMutation.isPending ? 'Construindo Imagem…' : 'Construir Imagem Docker'}</span>
            </button>
          </section>
          )}

          <section className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)]">
              <h2 className="text-sm font-semibold text-[var(--text)]">Imagens Disponíveis ({images.length})</h2>
            </div>
            {images.length === 0 ? (
              <p className="p-8 text-center text-sm text-[var(--text-muted)]">Nenhuma imagem listada pelo runtime.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-[460px] overflow-y-auto">
                {images.map((img) => (
                  <li key={img.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-[var(--text)] truncate">
                        {img.tags?.[0] || img.id.slice(0, 16)}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--text-muted)]">{img.id.slice(0, 20)}</p>
                    </div>
                    <span className="font-mono text-[var(--text-muted)] shrink-0">{img.sizeBytes ? formatBytes(img.sizeBytes) : '—'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Ephemeral Templates */}
      {tab === 'templates' && (
        <div className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]' : ''} gap-5 items-start`}>
          {isAdmin && (
          <section className="card p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--primary)]" /> Novo Template Efêmero
            </h2>
            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Nome do Template *
              <input className="input mt-1 text-xs" value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Ex.: Playwright Fast 1GB" />
            </label>
            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Descrição
              <input className="input mt-1 text-xs" value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} placeholder="Container isolado para regressão" />
            </label>
            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Imagem Base (Allowlist)
              <select className="input mt-1 font-mono text-xs" value={tplImage} onChange={(e) => setTplImage(e.target.value)}>
                {allowlistedBases.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-[var(--text-muted)]">
                RAM (MB)
                <input type="number" className="input mt-1 font-mono text-xs" value={tplMem} onChange={(e) => setTplMem(Number(e.target.value) || 1024)} />
              </label>
              <label className="block text-xs font-medium text-[var(--text-muted)]">
                TTL Auto-Destruição (s)
                <input type="number" className="input mt-1 font-mono text-xs" value={tplTtl} onChange={(e) => setTplTtl(Number(e.target.value) || 300)} />
              </label>
            </div>
            <button
              type="button"
              disabled={!tplName.trim() || createTemplateMutation.isPending}
              onClick={() => createTemplateMutation.mutate()}
              className="btn-primary w-full"
            >
              {createTemplateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Salvar Template</span>
            </button>
          </section>
          )}

          <section className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)]">
              <h2 className="text-sm font-semibold text-[var(--text)]">Templates Salvos ({templates.length})</h2>
            </div>
            {templates.length === 0 ? (
              <p className="p-8 text-center text-sm text-[var(--text-muted)]">Nenhum template efêmero cadastrado.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {templates.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)] truncate">{t.name}</p>
                      <p className="text-xs font-mono text-[var(--text-muted)] truncate">
                        {t.base_image} · {t.memory_mb} MB · TTL {t.ttl_seconds}s
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => deleteTemplateMutation.mutate(t.id)}
                        className="btn-ghost p-1.5 text-[var(--error)]"
                        title="Excluir template"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Tab 4: Self-Destructed Ephemeral Runs History */}
      {tab === 'history' && (
        <div className="space-y-3">
          <div className="card px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>
              Containers efêmeros gravam <strong className="text-[var(--text)]">stream ao vivo + vídeo (.webm)</strong> e aguardam o upload dos artefatos antes da auto-destruição.
            </span>
            <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-600 dark:text-emerald-300">
              Gravar Vídeo (.webm) Ativo
            </span>
          </div>
          <div className="card overflow-hidden">
          {ephemeralRuns.length === 0 ? (
            <p className="p-10 text-center text-sm text-[var(--text-muted)]">
              Nenhuma execução em container efêmero registrada ainda.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-left">
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Container</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Imagem</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Ciclo</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Início / Destruição</th>
                    <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)] text-right">Execução</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {ephemeralRuns.map((run) => (
                    <tr key={run.id} className="hover:bg-[var(--surface-2)]/50">
                      <td className="px-4 py-3 font-mono font-semibold text-[var(--text)]">{run.name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">{run.image_tag}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                          {run.status}
                          {run.destroy_reason ? ` (${run.destroy_reason})` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                        {formatDate(run.started_at)} → {run.destroyed_at ? formatDate(run.destroyed_at) : 'ativo'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {run.execution_id && (
                          <button
                            type="button"
                            onClick={() => navigate(`/executions/${run.execution_id}`)}
                            className="btn-secondary min-h-7 py-1 px-2 text-xs"
                          >
                            <ExternalLink className="w-3 h-3" /> Ver Vídeo / Run
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      )}
      <TechnicalDialog
        open={Boolean(confirmDestroy)}
        onClose={() => setConfirmDestroy(null)}
        eyebrow="Ação Destrutiva"
        title="Destruir container"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary text-xs" onClick={() => setConfirmDestroy(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={containerActionMutation.isPending}
              onClick={() => {
                if (!confirmDestroy) return;
                containerActionMutation.mutate({ id: confirmDestroy.id, action: 'destroy' });
                setConfirmDestroy(null);
              }}
            >
              Confirmar Destruição
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja destruir o container <strong className="font-mono" style={{ color: 'var(--ink)' }}>{confirmDestroy?.name}</strong>?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}
