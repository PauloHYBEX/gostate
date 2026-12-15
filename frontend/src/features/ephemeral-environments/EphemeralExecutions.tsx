import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Box, Play } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useThrottledQueryInvalidation } from '../../lib/socket';
import { formatDate } from '../../lib/utils';
import { ephemeralApi, ephemeralRunPath, runLabels, type RunState } from './api';

export function EphemeralRunBadge({ state }: { state: RunState }) {
  return <span className="run-badge" data-state={state}>{runLabels[state]}</span>;
}

export default function EphemeralExecutions({ projectId }: { projectId: string }) {
  const [offsets, setOffsets] = useState([0]);
  const offset = offsets[offsets.length - 1];
  const navigate = useNavigate();
  const client = useQueryClient();
  const key = ['ephemeral-history', projectId];
  const profile = useQuery({ queryKey: ['ephemeral-profile', projectId], queryFn: () => ephemeralApi.profile(projectId) });
  const history = useQuery({
    queryKey: [...key, offset],
    queryFn: () => ephemeralApi.history(projectId, offset),
    enabled: Boolean(profile.data?.profile),
  });
  useThrottledQueryInvalidation(['ephemeral:update', 'exec:finished', 'exec:update'], [key], 800, Boolean(profile.data?.profile));
  const start = useMutation({
    mutationFn: () => ephemeralApi.start(projectId),
    onSuccess: ({ id }) => {
      void client.invalidateQueries({ queryKey: key });
      navigate(ephemeralRunPath(projectId, id));
    },
    onError: () => void client.invalidateQueries({ queryKey: key }),
  });
  if (profile.isError) return <p role="alert" className="card p-4 text-sm">Não foi possível consultar o ambiente efêmero do projeto.</p>;
  if (!profile.data?.profile) return null;

  return (
    <section className="card overflow-hidden flex-shrink-0" aria-labelledby="ephemeral-executions-title">
      <header className="section-header">
        <div className="flex items-start gap-3 min-w-0">
          <span className="section-icon"><Box size={20} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h2 id="ephemeral-executions-title" className="font-semibold">Lançamento de pedidos 2127</h2>
            <p className="text-sm text-text-muted">Ambiente efêmero no Kiri · 3 cenários Playwright</p>
          </div>
        </div>
        {history.data?.canStart && (
          <button type="button" className="btn-primary" disabled={history.data.active || start.isPending} onClick={() => start.mutate()}>
            <Play size={16} aria-hidden="true" />
            {history.data.active ? 'Execução em andamento' : 'Executar 3 cenários reais'}
          </button>
        )}
      </header>
      {start.isError && <p role="alert" className="px-4 py-3 text-sm text-error">A solicitação não foi aceita. Confira se já existe uma execução em andamento.</p>}
      {history.isPending && <p role="status" className="p-4 text-sm text-text-muted">Carregando histórico…</p>}
      {history.isError && <p role="alert" className="p-4 text-sm text-error">Não foi possível carregar o histórico.</p>}
      {history.data && (
        <div className="border-t border-border">
          {history.data.runs.length === 0 ? (
            <p className="p-4 text-sm text-text-muted">Nenhuma execução neste ambiente.</p>
          ) : (
            <ul aria-label="Histórico de execuções efêmeras" className="divide-y divide-border">
              {history.data.runs.map(run => (
                <li key={run.id}>
                  <Link className="execution-history-link" to={ephemeralRunPath(projectId, run.id)} aria-label={`Ver execução ${run.id.slice(0, 8)}`}>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{formatDate(run.createdAt)}</span>
                      <span className="block text-xs text-text-muted font-mono">{run.id.slice(0, 8)}</span>
                    </span>
                    <EphemeralRunBadge state={run.state} />
                    <ArrowRight size={16} className="shrink-0 ml-auto text-primary" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {(offset > 0 || history.data.nextOffset !== null) && (
            <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-t border-border">
              <button className="btn-ghost text-sm" disabled={offset === 0} onClick={() => setOffsets(offsets.slice(0, -1))}>Anterior</button>
              <span className="text-xs text-text-muted">Página {offsets.length}</span>
              <button className="btn-ghost text-sm" disabled={history.data.nextOffset === null} onClick={() => {
                const next = history.data?.nextOffset;
                if (next != null) setOffsets([...offsets, next]);
              }}>Próxima</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
