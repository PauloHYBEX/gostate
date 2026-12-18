import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { extractApiError } from '@shared/formatters';
import type { JsonPayload, TestCaseStepDto } from '../../lib/api';
import {
  qaAuthoringApi,
  type AiValidateResponse,
  type ValidateCaseResponse,
  type ValidationAutoFix,
} from './api';

export interface CaseValidationPanelProps {
  title?: string;
  url?: string;
  browser?: string;
  steps?: TestCaseStepDto[];
  gherkin?: string;
  script?: string;
  automationBase?: JsonPayload;
  onApplyAutoFix?: (fix: ValidationAutoFix) => void;
}

const GRADE_STYLE: Record<string, string> = {
  A: 'border-emerald-500/40 bg-emerald-500/15 text-[var(--emerald)]',
  B: 'border-cyan-500/40 bg-cyan-500/15 text-[var(--cyan)]',
  C: 'border-amber-500/40 bg-amber-500/15 text-[var(--amber)]',
  D: 'border-rose-500/40 bg-rose-500/15 text-[var(--rose)]',
  F: 'border-red-500/40 bg-red-500/15 text-[var(--brand)]',
};

export default function CaseValidationPanel({
  title,
  url,
  browser = 'chromium',
  steps,
  gherkin,
  script,
  automationBase,
  onApplyAutoFix,
}: CaseValidationPanelProps) {
  const toast = useToast();
  const [report, setReport] = useState<ValidateCaseResponse | AiValidateResponse | null>(null);

  const aiConfigQuery = useQuery({
    queryKey: ['qa-authoring-ai-config'],
    queryFn: async () => (await qaAuthoringApi.getAiConfig()).data.config,
    retry: false,
  });

  const payload = { title, url, browser, steps, gherkin, script, automationBase };

  const validateMutation = useMutation({
    mutationFn: () => qaAuthoringApi.validateCase(payload),
    onSuccess: (res) => {
      setReport(res.data);
      toast.success(`Validação concluída: Nota ${res.data.grade} (${res.data.score}/100).`);
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro ao validar caso de teste.')),
  });

  const aiValidateMutation = useMutation({
    mutationFn: () => qaAuthoringApi.aiValidate(payload),
    onSuccess: (res) => {
      setReport(res.data);
      toast.success(`Análise IA (${res.data.providerUsed}) concluída: Nota ${res.data.grade}.`);
    },
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro na validação com IA.')),
  });

  const aiConfig = aiConfigQuery.data;
  const isAiReport = report && 'providerUsed' in report;

  return (
    <section aria-label="Validação de qualidade e IA" className="card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text)]">Validar Qualidade & IA</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Audita seletores frágeis, asserções ausentes, esperas fixas e boas práticas Playwright.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text)]">
          <Bot className="w-3.5 h-3.5 text-[var(--primary)]" />
          {aiConfig?.enabled
            ? `${aiConfig.provider} (${aiConfig.model || 'padrão'})`
            : 'Heurística Local'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={validateMutation.isPending || aiValidateMutation.isPending}
          onClick={() => validateMutation.mutate()}
          className="btn-secondary text-xs"
        >
          {validateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" />}
          <span>Validar Regras</span>
        </button>

        <button
          type="button"
          disabled={validateMutation.isPending || aiValidateMutation.isPending}
          onClick={() => aiValidateMutation.mutate()}
          className="btn-primary text-xs"
        >
          {aiValidateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>Validar Qualidade & IA</span>
        </button>

        {!aiConfig?.enabled && (
          <span className="text-[11px] text-[var(--text-muted)]">
            Provedor LLM externo opcional pode ser habilitado no Admin Console.
          </span>
        )}
      </div>

      {report && (
        <div className="space-y-4 pt-3 border-t border-[var(--border)]">
          {/* Score & Grade Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3">
            <div className="flex items-center gap-3">
              <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border text-lg font-extrabold font-mono ${GRADE_STYLE[report.grade] || GRADE_STYLE.C}`}>
                {report.grade}
              </span>
              <div>
                <p className="text-sm font-bold text-[var(--text)]">
                  Score {report.score}/100 · {report.valid ? 'Aprovado na auditoria' : 'Ajustes recomendados'}
                </p>
                {isAiReport && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Motor: <span className="font-mono">{report.providerUsed}</span>
                    {report.fallbackUsed ? ' (fallback local aplicado)' : ''}
                  </p>
                )}
              </div>
            </div>
          </div>

          {isAiReport && report.summary && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-3 text-xs leading-relaxed text-[var(--text)]">
              {report.summary}
            </div>
          )}

          {/* Checks Grid */}
          {report.checks.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {report.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2 text-xs"
                >
                  {chk.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
                  ) : chk.severity === 'error' ? (
                    <XCircle className="w-3.5 h-3.5 text-[var(--error)] shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning)] shrink-0" />
                  )}
                  <span className="truncate text-[var(--text)]">{chk.label}</span>
                </div>
              ))}
            </div>
          )}

          {/* Issues & Auto-fixes */}
          {report.issues.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Pontos encontrados ({report.issues.length})
              </p>
              <ul className="space-y-2">
                {report.issues.map((issue) => (
                  <li
                    key={issue.id}
                    className={`rounded-lg border p-2.5 text-xs space-y-1 ${
                      issue.severity === 'error'
                        ? 'border-rose-500/35 bg-rose-500/8'
                        : 'border-amber-500/35 bg-amber-500/8'
                    }`}
                  >
                    <p className="font-semibold text-[var(--text)]">
                      {issue.stepIndex != null ? `Passo ${issue.stepIndex + 1}: ` : ''}
                      {issue.message}
                    </p>
                    {issue.suggestion && (
                      <p className="text-[11px] text-[var(--text-muted)]">{issue.suggestion}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.autoFixes.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Correções automáticas (1 clique)
              </p>
              <div className="flex flex-wrap gap-2">
                {report.autoFixes.map((fix) => (
                  <button
                    key={fix.id}
                    type="button"
                    onClick={() => {
                      onApplyAutoFix?.(fix);
                      toast.success(`Correção "${fix.label}" aplicada.`);
                    }}
                    className="btn-secondary min-h-8 py-1 px-2.5 text-xs border-[var(--primary)]/40"
                  >
                    <Wrench className="w-3 h-3 text-[var(--primary)]" />
                    <span>{fix.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isAiReport && report.recommendations.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Recomendações
              </p>
              <ul className="list-disc ml-4 space-y-1 text-xs text-[var(--text-muted)]">
                {report.recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
