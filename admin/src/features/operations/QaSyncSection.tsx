import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Calendar, CheckCircle2, FolderSync, Loader2, Trash2 } from 'lucide-react';
import { formatDate, extractApiError } from '@shared';
import { adminApi, AdminOverview, qaHubApi } from '../../api';
import { useToast } from '../../components/Toast';

export interface QaSyncSectionProps {
  workspacePath: string;
  qaHub?: AdminOverview['qa_hub'];
}

export function QaSyncSection({ workspacePath, qaHub }: QaSyncSectionProps) {
  const qc = useQueryClient();
  const { notify } = useToast();

  const today = new Date().toISOString().slice(0, 10);
  const [cleanFrom, setCleanFrom] = useState('');
  const [cleanTo, setCleanTo] = useState(today);
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const syncQa = useMutation({
    mutationFn: () => qaHubApi.sync(workspacePath.trim() || undefined),
    onSuccess: (res) => {
      const d = res.data;
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify(
        `Sincronização concluída: ${d.specs} specs, ${d.sprints} sprints, ${d.runs} runs, ${d.evidences} evidências.`
      );
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao sincronizar QA Workspace.'), 'error');
    },
  });

  const cleanup = useMutation({
    mutationFn: () =>
      adminApi.cleanupArtifacts({
        from: cleanFrom || undefined,
        to: cleanTo || undefined,
      }),
    onSuccess: (res) => {
      const { deleted_records, deleted_files } = res.data;
      setConfirmCleanup(false);
      qc.invalidateQueries({ queryKey: ['admin-artifacts'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify(`${deleted_records} registro(s) e ${deleted_files} arquivo(s) removidos.`, 'info');
    },
    onError: (err: unknown) => {
      setConfirmCleanup(false);
      notify(extractApiError(err, 'Erro ao limpar artefatos.'), 'error');
    },
  });

  return (
    <div className="space-y-5">
      <section className="oc-pane overflow-hidden">
        <div className="oc-pane-head">
          <span className="flex items-center gap-2">
            <FolderSync className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
            <span>[02] WORKSPACE QA</span>
          </span>
          <span className="oc-role-badge" data-tone={qaHub?.synced ? 'emerald' : 'amber'}>
            {qaHub?.synced ? 'SINCRONIZADO' : 'PENDENTE'}
          </span>
        </div>

        <div className="space-y-3.5 p-4">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
            Importa specs (<code className="font-mono">.spec.mjs</code>), resultados (
            <code className="font-mono">.result.json</code>), evidências, docs e componentes sem duplicação.
          </p>

          {qaHub && (
            <div className="card-muted space-y-1.5 p-3 font-mono text-xs tabular-nums">
              <div className="flex justify-between">
                <span style={{ color: 'var(--muted)' }}>CATÁLOGO:</span>
                <span style={{ color: 'var(--ink)' }}>
                  {qaHub.specs} specs · {qaHub.evidences} evidências
                </span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--muted)' }}>ÚLTIMA SYNC:</span>
                <span style={{ color: 'var(--ink)' }}>{formatDate(qaHub.last_synced_at)}</span>
              </div>
            </div>
          )}

          <button
            type="button"
            className="btn-primary w-full"
            disabled={syncQa.isPending}
            onClick={() => syncQa.mutate()}
          >
            {syncQa.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FolderSync className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{syncQa.isPending ? 'Sincronizando...' : 'Sincronizar Pasta QA Agora'}</span>
          </button>
        </div>
      </section>

      <section className="oc-pane overflow-hidden">
        <div className="oc-pane-head">
          <span className="flex items-center gap-2">
            <Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>[03] LIMPEZA DE ARTEFATOS</span>
          </span>
        </div>

        <div className="space-y-3.5 p-4">
          <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
            Remove vídeos, screenshots e registros do intervalo informado para liberar armazenamento.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cleanup-from" className="field-label mb-1 flex items-center gap-1">
                <Calendar className="h-3 w-3" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                <span>De</span>
              </label>
              <input
                id="cleanup-from"
                type="date"
                className="input font-mono text-xs"
                value={cleanFrom}
                onChange={(e) => setCleanFrom(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="cleanup-to" className="field-label mb-1 flex items-center gap-1">
                <Calendar className="h-3 w-3" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                <span>Até</span>
              </label>
              <input
                id="cleanup-to"
                type="date"
                className="input font-mono text-xs"
                value={cleanTo}
                onChange={(e) => setCleanTo(e.target.value)}
              />
            </div>
          </div>

          {!confirmCleanup ? (
            <button type="button" className="btn-danger w-full" onClick={() => setConfirmCleanup(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>
                Limpar artefatos{cleanFrom ? ` de ${cleanFrom}` : ''}
                {cleanTo ? ` até ${cleanTo}` : ''}
              </span>
            </button>
          ) : (
            <div
              className="space-y-3 rounded-[6px] border p-3"
              style={{
                background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
                borderColor: 'color-mix(in srgb, var(--brand) 40%, var(--hair))',
              }}
            >
              <div className="flex items-start gap-2 text-xs" style={{ color: 'var(--brand)' }}>
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Ação irreversível: exclui arquivos em disco e registros do intervalo.</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-danger flex-1 !min-h-8 text-xs"
                  disabled={cleanup.isPending}
                  onClick={() => cleanup.mutate()}
                >
                  {cleanup.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Confirmar exclusão</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary !min-h-8 text-xs"
                  onClick={() => setConfirmCleanup(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
