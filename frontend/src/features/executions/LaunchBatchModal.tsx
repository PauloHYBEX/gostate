import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, Zap } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';
import { environmentsApi, suitesApi, testPlansApi, type EnvironmentDto } from '../../lib/api';
import { useToast } from '../../components/Toast';
import { execEngineApi } from './api';

export interface ProjectOption {
  id: string;
  name: string;
}

interface NamedItem {
  id: string;
  name: string;
}

export default function LaunchBatchModal({
  projects,
  initialProjectId,
  onClose,
  onLaunched,
}: {
  projects: ProjectOption[];
  initialProjectId: string;
  onClose: () => void;
  onLaunched: () => void;
}) {
  const toast = useToast();
  const [projectId, setProjectId] = useState(initialProjectId || projects[0]?.id || '');
  const [targetType, setTargetType] = useState<'suite' | 'plan'>('suite');
  const [targetId, setTargetId] = useState('');
  const [environmentId, setEnvironmentId] = useState('');
  const [browser, setBrowser] = useState('chromium');
  const [maxParallel, setMaxParallel] = useState(3);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenshotEnabled, setScreenshotEnabled] = useState(true);

  const { data: suitesData } = useQuery({
    queryKey: ['batch-suites', projectId],
    queryFn: () => suitesApi.list(projectId),
    enabled: Boolean(projectId),
  });
  const { data: plansData } = useQuery({
    queryKey: ['batch-plans', projectId],
    queryFn: () => testPlansApi.list(projectId),
    enabled: Boolean(projectId),
  });
  const { data: envsData } = useQuery({
    queryKey: ['batch-envs', projectId],
    queryFn: () => environmentsApi.list(projectId),
    enabled: Boolean(projectId),
  });

  const suites = (suitesData?.data?.suites || []) as NamedItem[];
  const plans = (plansData?.data?.items || []) as NamedItem[];
  const envs = (envsData?.data?.items || []) as EnvironmentDto[];

  const launchMutation = useMutation({
    mutationFn: () =>
      execEngineApi.createBatch({
        project_id: projectId,
        ...(targetType === 'suite' ? { suite_id: targetId } : { test_plan_id: targetId }),
        ...(environmentId ? { environment_id: environmentId } : {}),
        max_parallel: maxParallel,
        browsers: [browser],
        video_enabled: videoEnabled,
        screenshot_enabled: screenshotEnabled,
        trigger_source: targetType === 'suite' ? 'suite' : 'plan',
      }),
    onSuccess: (res) => {
      toast.success(
        `Lote paralelo criado (${res.data.executions?.length || res.data.batch.total_items} execuções, ${maxParallel}x)`
      );
      onLaunched();
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao lançar lote paralelo')),
  });

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      size="md"
      eyebrow="Orquestração Paralela"
      title="Execução em Lote (Paralela)"
      ariaLabel="Lançar lote paralelo"
      footer={
        <>
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={!projectId || !targetId || launchMutation.isPending}
            onClick={() => launchMutation.mutate()}
            className="btn-primary flex-1"
          >
            {launchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            <span>Disparar {maxParallel}x</span>
          </button>
        </>
      }
    >
      <div className="p-5 space-y-3">
        <label className="block text-xs font-medium text-[var(--text-muted)]">
          Projeto
          <select
            className="input mt-1"
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setTargetId('');
              setEnvironmentId('');
            }}
          >
            <option value="">Selecione um projeto</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setTargetType('suite');
              setTargetId('');
            }}
            className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
              targetType === 'suite'
                ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
            }`}
          >
            Suíte / Coleção
          </button>
          <button
            type="button"
            onClick={() => {
              setTargetType('plan');
              setTargetId('');
            }}
            className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
              targetType === 'plan'
                ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
            }`}
          >
            Plano de Teste
          </button>
        </div>

        <label className="block text-xs font-medium text-[var(--text-muted)]">
          {targetType === 'suite' ? 'Suíte' : 'Plano de Teste'}
          <select className="input mt-1" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">Selecione…</option>
            {(targetType === 'suite' ? suites : plans).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Ambiente
            <select className="input mt-1" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)}>
              <option value="">Padrão</option>
              {envs.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Navegador
            <select className="input mt-1" value={browser} onChange={(e) => setBrowser(e.target.value)}>
              <option value="chromium">Chromium</option>
              <option value="firefox">Firefox</option>
              <option value="webkit">WebKit</option>
            </select>
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-muted)]">Testes simultâneos</span>
            <span className="font-mono font-bold text-[var(--primary)] tabular-nums">{maxParallel}x</span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={maxParallel}
            onChange={(e) => setMaxParallel(Number(e.target.value))}
            className="w-full accent-[var(--action)]"
          />
        </div>

        <div className="flex flex-wrap gap-4 pt-1">
          <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={screenshotEnabled} onChange={(e) => setScreenshotEnabled(e.target.checked)} />
            Capturas de tela
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={videoEnabled} onChange={(e) => setVideoEnabled(e.target.checked)} />
            Vídeo
          </label>
        </div>
      </div>
    </TechnicalDialog>
  );
}
