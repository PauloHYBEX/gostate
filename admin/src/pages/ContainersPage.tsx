import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Box, Loader2, Plus, RefreshCw } from 'lucide-react';
import { TechnicalDialog, extractApiError } from '@shared';
import {
  containersApi,
  ContainerImageInfo,
  EphemeralRunRecord,
  EphemeralTemplate,
  ManagedContainerInfo,
} from '../api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { useToast } from '../components/Toast';
import { DEFAULT_ALLOWLISTED_IMAGES, isAllowlistedImage } from '../features/containers/containerUtils';
import { SpawnContainerDialog } from '../features/containers/SpawnContainerDialog';
import { ContainersFleetTab } from '../features/containers/ContainersFleetTab';
import { CustomImagesTab } from '../features/containers/CustomImagesTab';
import { EphemeralTemplatesTab } from '../features/containers/EphemeralTemplatesTab';
import { EphemeralRunsTab } from '../features/containers/EphemeralRunsTab';

type ContainerTab = 'containers' | 'images' | 'templates' | 'ephemeral';

export default function ContainersPage() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [tab, setTab] = useState<ContainerTab>('containers');
  const [spawnOpen, setSpawnOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<ManagedContainerInfo | null>(null);

  const {
    data: runtimeRes,
    isError: runtimeError,
    refetch: refetchRuntime,
  } = useQuery({
    queryKey: ['admin-containers-runtime'],
    queryFn: () => containersApi.getRuntimeStatus(),
  });

  const {
    data: containersRes,
    isLoading: containersLoading,
    isError: containersError,
    refetch: refetchContainers,
  } = useQuery({
    queryKey: ['admin-containers'],
    queryFn: () => containersApi.list(),
  });

  const {
    data: imagesRes,
    isLoading: imagesLoading,
    isError: imagesError,
    refetch: refetchImages,
  } = useQuery({
    queryKey: ['admin-containers-images'],
    queryFn: () => containersApi.listImages(),
  });

  const {
    data: templatesRes,
    isLoading: templatesLoading,
    isError: templatesError,
    refetch: refetchTemplates,
  } = useQuery({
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

  const baseImages = useMemo(
    () =>
      runtime?.allowlistedBaseImages?.length
        ? runtime.allowlistedBaseImages
        : [...DEFAULT_ALLOWLISTED_IMAGES],
    [runtime?.allowlistedBaseImages]
  );

  const templateAllowedImages = useMemo(() => {
    const tags = new Set<string>(baseImages);
    for (const img of images) {
      for (const t of img.tags || []) {
        if (isAllowlistedImage(t, baseImages)) {
          tags.add(t);
        }
      }
    }
    return Array.from(tags);
  }, [images, baseImages]);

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
    onError: (err: unknown) => {
      setConfirmRemove(null);
      notify(extractApiError(err, 'Erro ao operar container.'), 'error');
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
      <SpawnContainerDialog
        open={spawnOpen}
        templates={templates}
        images={images}
        allowlistedBaseImages={baseImages}
        onClose={() => setSpawnOpen(false)}
        onSuccess={() => {
          invalidateAll();
          notify('Container iniciado com sucesso.');
        }}
        onError={(msg) => notify(msg, 'error')}
      />

      <TechnicalDialog
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        eyebrow="Remoção Forçada"
        title="Remover container gerenciado"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmRemove(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={containerAction.isPending}
              onClick={() => confirmRemove && containerAction.mutate({ id: confirmRemove.dockerId, op: 'remove' })}
            >
              {containerAction.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Remover container</span>
            </button>
          </>
        }
      >
        {confirmRemove && (
          <div className="flex items-start gap-3 p-5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <p className="text-sm leading-relaxed" style={{ color: 'var(--muted-2)' }}>
              Deseja forçar a remoção do container{' '}
              <strong className="font-mono" style={{ color: 'var(--ink)' }}>
                {confirmRemove.name}
              </strong>
              ? Volumes anônimos associados serão descartados.
            </p>
          </div>
        )}
      </TechnicalDialog>

      <header className="page-header">
        <div>
          <span className="eyebrow">Runtime Kiri / Docker · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <Box className="h-5 w-5 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
            <span>Containers, Imagens & Efêmeros</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Gerencie containers isolados, construa imagens customizadas e acompanhe execuções efêmeras autodestrutivas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" onClick={invalidateAll}>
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

      <div className="oc-ribbon">
        <div>
          <p className="eyebrow">Engine</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="status-pill" data-tone={runtime?.available ? 'success' : 'warning'}>
              {runtime?.available ? 'CONECTADA' : 'INDISPONÍVEL'}
            </span>
            {runtime?.engineVersion && (
              <span className="font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                v{runtime.engineVersion}
              </span>
            )}
          </div>
        </div>
        <div>
          <p className="eyebrow">Socket / Rede</p>
          <p className="mt-1.5 truncate font-mono text-xs" style={{ color: 'var(--ink)' }}>
            {runtime?.socketPath || '/var/run/docker.sock'}
          </p>
          {runtime?.network && (
            <p className="font-mono text-[11px]" style={{ color: 'var(--muted-2)' }}>
              rede: {runtime.network}
            </p>
          )}
        </div>
        <div>
          <p className="eyebrow">Gerenciados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {runtime?.managedCount ?? 0}
          </p>
        </div>
        <div>
          <p className="eyebrow">Efêmeros Ativos</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--cyan)' }}>
            {runtime?.activeEphemeralCount ?? 0}
          </p>
        </div>
      </div>

      {runtimeError ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="flex items-center gap-2" style={{ color: 'var(--brand)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível consultar o status do runtime Docker/Kiri.</span>
          </div>
          <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={() => refetchRuntime()}>
            Tentar novamente
          </button>
        </div>
      ) : runtime && !runtime.available && runtime.error ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono text-xs" style={{ color: 'var(--amber)' }}>
          <span>{runtime.error}</span>
          <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={() => refetchRuntime()}>
            Tentar novamente
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5 border-b pb-3" style={{ borderColor: 'var(--hair)' }}>
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className="inline-flex items-center gap-2 rounded-[6px] border px-3 py-1.5 font-mono text-xs font-semibold transition-colors"
              style={
                active
                  ? { background: 'var(--brand-2)', borderColor: 'var(--brand-2)', color: '#ffffff' }
                  : { background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--muted-2)' }
              }
            >
              <span>{t.label}</span>
              {t.count !== undefined && (
                <span
                  className="rounded-[4px] px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
                  style={
                    active
                      ? { background: 'rgba(255,255,255,0.2)', color: '#ffffff' }
                      : { background: 'var(--pane-solid)', color: 'var(--muted-2)' }
                  }
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'containers' && (
        <ContainersFleetTab
          containers={containers}
          loading={containersLoading}
          error={containersError}
          actionPending={containerAction.isPending}
          onRefetch={() => refetchContainers()}
          onAction={(id, op) => containerAction.mutate({ id, op })}
          onRequestRemove={setConfirmRemove}
        />
      )}

      {tab === 'images' && (
        <CustomImagesTab
          runtimeAvailable={Boolean(runtime?.available)}
          baseImages={baseImages}
          images={images}
          loading={imagesLoading}
          error={imagesError}
          onRefetch={() => refetchImages()}
          onBuilt={invalidateAll}
        />
      )}

      {tab === 'templates' && (
        <EphemeralTemplatesTab
          allowedImages={templateAllowedImages}
          templates={templates}
          loading={templatesLoading}
          error={templatesError}
          onRefetch={() => refetchTemplates()}
          onMutated={invalidateAll}
        />
      )}

      {tab === 'ephemeral' && (
        <EphemeralRunsTab
          runs={ephemeralRuns}
          error={containersError}
          onRefetch={() => refetchContainers()}
        />
      )}
    </div>
  );
}
