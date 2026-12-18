import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Crosshair,
  Globe,
  Loader2,
  MousePointerClick,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { extractApiError } from '@shared/formatters';
import { qaAuthoringApi, type InspectSelectorsResponse, type SelectorCandidate } from './api';

export interface SelectorInspectorPanelProps {
  initialUrl?: string;
  onSelectSelector?: (selector: string, candidate: SelectorCandidate) => void;
  compact?: boolean;
}

const STRATEGY_BADGE: Record<SelectorCandidate['strategy'], string> = {
  'data-testid': 'border-emerald-500/40 bg-emerald-500/12 text-[var(--emerald)]',
  role: 'border-cyan-500/40 bg-cyan-500/12 text-[var(--cyan)]',
  label: 'border-cyan-500/40 bg-cyan-500/12 text-[var(--cyan)]',
  placeholder: 'border-emerald-500/40 bg-emerald-500/12 text-[var(--emerald)]',
  id: 'border-amber-500/40 bg-amber-500/12 text-[var(--amber)]',
  css: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]',
};

function scoreTone(score: number) {
  if (score >= 85) return 'text-[var(--success)] border-emerald-500/35 bg-emerald-500/10';
  if (score >= 65) return 'text-[var(--cyan)] border-cyan-500/35 bg-cyan-500/10';
  if (score >= 45) return 'text-[var(--warning)] border-amber-500/35 bg-amber-500/10';
  return 'text-[var(--error)] border-rose-500/35 bg-rose-500/10';
}

export default function SelectorInspectorPanel({
  initialUrl = '',
  onSelectSelector,
  compact = false,
}: SelectorInspectorPanelProps) {
  const toast = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [targetHint, setTargetHint] = useState('');
  const [customSelector, setCustomSelector] = useState('');
  const [result, setResult] = useState<InspectSelectorsResponse | null>(null);
  const [copiedSelector, setCopiedSelector] = useState<string | null>(null);

  const inspectMutation = useMutation({
    mutationFn: () =>
      qaAuthoringApi.inspectSelectors({
        url: url.trim(),
        targetHint: targetHint.trim() || undefined,
        customSelector: customSelector.trim() || undefined,
      }),
    onSuccess: (res) => {
      setResult(res.data);
      toast.success(`${res.data.selectors.length} seletores capturados (${res.data.source === 'agent' ? 'Agente Playwright' : 'DOM HTTP'}).`);
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Falha ao inspecionar seletores da URL.'));
    },
  });

  const handleCopy = (selector: string) => {
    navigator.clipboard.writeText(selector).then(() => {
      setCopiedSelector(selector);
      setTimeout(() => setCopiedSelector(null), 1500);
    });
  };

  return (
    <section aria-label="Inspetor de seletores reais" className={`card ${compact ? 'p-3.5' : 'p-4 sm:p-5'} space-y-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Crosshair className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text)]">Capturar Seletores Reais</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Extrai locators resilientes (<code className="font-mono">data-testid</code>, <code className="font-mono">role</code>, <code className="font-mono">label</code>) com score de estabilidade.
            </p>
          </div>
        </div>
        {result && (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text)]">
            <ShieldCheck className="w-3 h-3 text-[var(--primary)]" />
            {result.source === 'agent' ? `Agente: ${result.agentName || 'Online'}` : 'Fallback DOM HTTP'}
          </span>
        )}
      </div>

      <div className={`grid grid-cols-1 ${compact ? 'gap-2.5' : 'sm:grid-cols-2 lg:grid-cols-4 gap-3'} items-end`}>
        <label className={`block text-xs text-[var(--text-muted)] ${compact ? '' : 'lg:col-span-2'}`}>
          URL da página alvo *
          <div className="relative mt-1">
            <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              className="input pl-8 font-mono text-xs"
              placeholder={typeof window !== 'undefined' ? `${window.location.origin}/api/qa-fixtures/...` : 'https://app.exemplo.com/login'}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
        </label>

        <label className="block text-xs text-[var(--text-muted)]">
          Elemento / dica (opcional)
          <div className="relative mt-1">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              className="input pl-8 text-xs"
              placeholder="Ex.: salvar, login, email"
              value={targetHint}
              onChange={(e) => setTargetHint(e.target.value)}
            />
          </div>
        </label>

        <button
          type="button"
          disabled={!url.trim() || inspectMutation.isPending}
          onClick={() => inspectMutation.mutate()}
          className="btn-primary text-xs w-full"
        >
          {inspectMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
          <span>{inspectMutation.isPending ? 'Capturando…' : 'Capturar Seletores'}</span>
        </button>
      </div>

      <label className="block text-xs text-[var(--text-muted)]">
        Testar seletor customizado (opcional)
        <input
          className="input mt-1 font-mono text-xs"
          placeholder="Ex.: [data-testid='btn-submit'] ou button.primary"
          value={customSelector}
          onChange={(e) => setCustomSelector(e.target.value)}
        />
      </label>

      {result && (
        <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--text)] truncate">
              {result.title || result.url}
            </span>
            {result.customMatchCount !== null && (
              <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                Seletor customizado: {result.customMatchCount} match(es)
              </span>
            )}
          </div>

          {result.selectors.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4 text-center">
              Nenhum seletor interativo encontrado para os critérios informados.
            </p>
          ) : (
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {result.selectors.map((cand, idx) => (
                <li
                  key={`${cand.selector}-${idx}`}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/65 p-2.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${STRATEGY_BADGE[cand.strategy] || STRATEGY_BADGE.css}`}>
                        {cand.strategy}
                      </span>
                      <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${scoreTone(cand.score)}`}>
                        Score {cand.score}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        &lt;{cand.tag}&gt; · {cand.matchCount}x
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(cand.selector)}
                        className="btn-ghost p-1 text-xs"
                        title="Copiar seletor"
                      >
                        {copiedSelector === cand.selector ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      {onSelectSelector && (
                        <button
                          type="button"
                          onClick={() => onSelectSelector(cand.selector, cand)}
                          className="btn-secondary min-h-7 py-0.5 px-2 text-[11px]"
                        >
                          <MousePointerClick className="w-3 h-3 text-[var(--primary)]" />
                          <span>Usar Seletor</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="font-mono text-xs text-[var(--text)] break-all bg-[var(--surface-1)] rounded px-2 py-1 border border-[var(--border)]">
                    {cand.selector}
                  </p>
                  {(cand.label || cand.text) && (
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {cand.label || cand.text}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
