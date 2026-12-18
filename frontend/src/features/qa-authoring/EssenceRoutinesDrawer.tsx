import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Layers,
  Loader2,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Tag,
  Wand2,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { extractApiError } from '@shared/formatters';
import { qaAuthoringApi, type EssenceRoutineItem, type FromEssenceRoutineResponse } from './api';

export interface EssenceRoutinesPanelProps {
  projectId?: string;
  suiteId?: string;
  saveToProject?: boolean;
  onGenerated: (result: FromEssenceRoutineResponse) => void;
}

export default function EssenceRoutinesPanel({
  projectId,
  suiteId,
  saveToProject = false,
  onGenerated,
}: EssenceRoutinesPanelProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string>('');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');

  const routinesQuery = useQuery({
    queryKey: ['essence-routines'],
    queryFn: async () => (await qaAuthoringApi.getEssenceRoutines()).data.routines || [],
  });

  const routines: EssenceRoutineItem[] = routinesQuery.data || [];
  const activeRoutine = routines.find((r) => r.id === selectedId) || routines[0] || null;

  const generateMutation = useMutation({
    mutationFn: async (routine: EssenceRoutineItem) => {
      const res = await qaAuthoringApi.fromEssenceRoutine({
        routineId: routine.id,
        projectId,
        suiteId,
        baseUrl: customBaseUrl.trim() || routine.defaultBaseUrl,
        title: customTitle.trim() || undefined,
        save: saveToProject,
      });
      return res.data;
    },
    onSuccess: (data) => {
      toast.success(saveToProject ? `Caso "${data.title}" criado na coleção.` : `Rotina "${data.title}" aplicada ao rascunho.`);
      onGenerated(data);
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Não foi possível gerar o teste a partir da rotina.'));
    },
  });

  if (routinesQuery.isPending) {
    return (
      <div className="card p-8 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
        <span>Carregando rotinas mapeadas do Essence QA…</span>
      </div>
    );
  }

  if (routinesQuery.isError) {
    return (
      <div
        role="alert"
        className="oc-pane p-4 flex items-center justify-between gap-3 font-mono text-xs"
        style={{ color: 'var(--brand)' }}
      >
        <span>Erro ao consultar /api/qa-authoring/essence-routines.</span>
        <button
          type="button"
          className="btn-secondary min-h-8 py-1 px-2.5 text-xs"
          onClick={() => void routinesQuery.refetch()}
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4 items-start">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Rotinas Essence QA ({routines.length})
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
          {routines.map((routine) => {
            const isSelected = activeRoutine?.id === routine.id;
            return (
              <button
                key={routine.id}
                type="button"
                onClick={() => {
                  setSelectedId(routine.id);
                  setCustomBaseUrl('');
                  setCustomTitle('');
                }}
                className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer space-y-2 ${
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                    : 'border-[var(--border)] bg-[var(--surface-1)] hover:bg-[var(--surface-2)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-sm font-semibold text-[var(--text)] block truncate">{routine.name}</span>
                    <span className="text-[11px] font-mono text-[var(--primary)]">{routine.category}</span>
                  </div>
                  <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                    {routine.stepsCount} passos
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] line-clamp-2">{routine.description}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {routine.tags.slice(0, 4).map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] border border-[var(--border)]"
                    >
                      <Tag className="w-2.5 h-2.5" /> {tag}
                    </span>
                  ))}
                  {routine.sampleSpecsCount > 0 && (
                    <span className="text-[10px] font-mono text-[var(--success)] ml-auto">
                      {routine.sampleSpecsCount} specs de referência
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {activeRoutine && (
        <div className="card p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-[var(--text)] truncate">{activeRoutine.name}</h3>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-1">{activeRoutine.description}</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Checkpoints incluídos
            </p>
            <ul className="space-y-1.5">
              {activeRoutine.checkpoints.map((cp, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs text-[var(--text)]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)] shrink-0 mt-0.5" />
                  <span>{cp}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border)]">
            <label className="block text-xs text-[var(--text-muted)]">
              Título do caso (opcional)
              <input
                className="input mt-1 text-xs"
                placeholder={activeRoutine.name}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              URL Alvo / Base
              <input
                className="input mt-1 font-mono text-xs"
                placeholder={activeRoutine.defaultBaseUrl}
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" /> Passos padrão ({activeRoutine.defaultSteps.length})
            </p>
            <ol className="space-y-1 max-h-40 overflow-y-auto pr-1">
              {activeRoutine.defaultSteps.map((st, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate text-[var(--text)]">
                    <span className="font-mono text-[var(--text-muted)] mr-1.5">{idx + 1}.</span>
                    {st.label || st.type}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--primary)] shrink-0">{st.type}</span>
                </li>
              ))}
            </ol>
          </div>

          <button
            type="button"
            disabled={generateMutation.isPending}
            onClick={() => generateMutation.mutate(activeRoutine)}
            className="btn-primary w-full"
          >
            {generateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : saveToProject ? <PlayCircle className="w-4 h-4" /> : <Wand2 className="w-4 h-4" />}
            <span>
              {saveToProject ? 'Criar Caso Pronto na Coleção & Abrir Editor' : 'Gerar & Aplicar no Editor (1 Clique)'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
