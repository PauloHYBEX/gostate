import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { formatDate } from '../../lib/utils';
import { ephemeralApi, executionsPath, isActiveRun, scenarioLabels } from './api';
import { EphemeralRunBadge } from './EphemeralExecutions';

export default function EphemeralExecutionDetail() {
  const { projectId = '', runId = '' } = useParams();
  const query = useQuery({
    queryKey: ['ephemeral-run', projectId, runId],
    queryFn: () => ephemeralApi.run(projectId, runId),
    refetchInterval: (q) => {
      if (typeof document !== 'undefined' && document.hidden) return false;
      return isActiveRun(q.state.data?.state) ? 2000 : false;
    },
    retry: false,
  });
  const run = query.data;
  const result = run?.result;
  const active = isActiveRun(run?.state);
  const live = useQuery({
    queryKey: ['ephemeral-live', projectId, runId],
    queryFn: () => ephemeralApi.live(projectId, runId),
    enabled: run?.state === 'preparing',
    refetchInterval: () => {
      if (typeof document !== 'undefined' && document.hidden) return false;
      return active ? 900 : false;
    },
    retry: false,
    gcTime: 0,
  });

  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden && isActiveRun(run?.state)) {
        void query.refetch();
        if (run?.state === 'preparing') void live.refetch();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [run?.state, query, live]);
  const video = useQuery({
    queryKey: ['ephemeral-video', projectId, runId],
    queryFn: () => ephemeralApi.video(projectId, runId),
    enabled: Boolean(run?.hasVideo && !active),
    gcTime: 0,
    staleTime: Infinity,
  });
  const [videoUrl, setVideoUrl] = useState<string>();
  useEffect(() => {
    setVideoUrl(undefined);
    if (!video.data) return;
    const url = URL.createObjectURL(video.data);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [video.data]);

  return (
    <article className="page-shell">
      <Link className="btn-secondary" to={executionsPath(projectId)}><ArrowLeft size={16} aria-hidden="true" /> Voltar para Execuções</Link>
      <header className="page-header">
        <div className="min-w-0">
          <h1>Lançamento de pedidos 2127</h1>
          <p className="mt-1 text-sm text-text-muted break-all">Execução {runId}</p>
        </div>
        {run && <EphemeralRunBadge state={run.state} />}
      </header>
      {query.isPending && <p role="status" className="card p-4">Carregando execução…</p>}
      {query.isError && (
        <div role="alert" className="card p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
            Não foi possível acessar esta execução.
          </p>
          <button type="button" className="btn-secondary text-xs" onClick={() => void query.refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      )}
      {run && (
        <>
          <div className={active || run.hasVideo ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}>
            {(active || run.hasVideo) && (
              <section className="card overflow-hidden" aria-labelledby="execution-playback">
                <div className="section-header py-3">
                  <h2 id="execution-playback" className="font-semibold">{active ? 'Navegador ao vivo' : 'Gravação da execução'}</h2>
                  {active && live.data && <span className="run-badge" data-state="passed">Ao vivo</span>}
                </div>
                <div className="execution-screen">
                  {active && live.data ? (
                    <img alt="Tela atual do teste no Kiri" src={live.data.image} />
                  ) : videoUrl ? (
                    <video aria-label="Gravação do teste no Kiri" controls playsInline preload="none" width={1280} height={720} poster={result?.screenshot ?? undefined} src={videoUrl} />
                  ) : (
                    <p role="status" className="p-6 text-sm text-center">
                      {video.isError ? 'Não foi possível carregar a gravação.' : active ? 'Aguardando o navegador da execução.' : 'Carregando gravação…'}
                    </p>
                  )}
                </div>
                {videoUrl && !active && <div className="p-3"><a className="btn-secondary" href={videoUrl} download={`execucao-${run.id}.webm`}>Baixar vídeo</a></div>}
              </section>
            )}
            <section className="card p-4 sm:p-5" aria-labelledby="execution-result">
              <h2 id="execution-result" className="font-semibold">Resultado</h2>
              <p role="status" className="mt-2 text-sm text-text-muted">
                {result?.message ?? (run.state === 'queued' ? 'Aguardando o trabalhador do Kiri.' : 'Preparando o ambiente ou executando os cenários.')}
              </p>
              {result && result.scenarios.length > 0 && (
                <ul className="mt-4 divide-y divide-border border-t border-border">
                  {result.scenarios.map(scenario => (
                    <li key={scenario.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                      <span className="font-mono">{scenario.id}</span>
                      <span className={scenario.status === 'passed' ? 'text-success' : scenario.status === 'failed' ? 'text-error' : 'text-text-muted'}>
                        {scenarioLabels[scenario.status]}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
          {result?.screenshot && (
            <section className="card p-4 sm:p-5 space-y-3" aria-labelledby="execution-evidence">
              <h2 id="execution-evidence" className="font-semibold">Evidência</h2>
              <img className="block h-auto max-w-full rounded-lg border border-border" alt="Captura do formulário real do Essence durante o teste" src={result.screenshot} />
              <a className="btn-secondary" href={result.screenshot} download={`evidencia-${run.id}.png`}>Baixar imagem</a>
            </section>
          )}
          <section className="card p-4 sm:p-5 space-y-4" aria-labelledby="execution-environment">
            <h2 id="execution-environment" className="font-semibold">Ambiente desta execução</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              {([['Frontend', run.profile.frontend], ['API', run.profile.backend]] as const).map(([label, revision]) => (
                <div key={label} className="min-w-0">
                  <dt className="font-semibold">{label}</dt>
                  <dd className="mt-1 break-words text-text-muted">{revision.ref}</dd>
                  <dd className="mt-1 break-all font-mono text-xs text-text-muted">{revision.commit}</dd>
                </div>
              ))}
              <div><dt className="font-semibold">Solicitada em</dt><dd className="text-text-muted">{formatDate(run.createdAt)}</dd></div>
              <div><dt className="font-semibold">Concluída em</dt><dd className="text-text-muted">{formatDate(run.finishedAt)}</dd></div>
              {result?.cleanupAt && <div><dt className="font-semibold">Descarte previsto do frontend</dt><dd className="text-text-muted">{formatDate(result.cleanupAt)}</dd></div>}
            </dl>
          </section>
        </>
      )}
    </article>
  );
}
