import { ArrowDown, Pencil } from 'lucide-react';

type FlowStep = { id?: string; _id?: number; type: string; label?: string; params?: Record<string, string> };

export default function TestFlow({ steps, labelFor, onEdit }: {
  steps: FlowStep[];
  labelFor: (type: string) => string;
  onEdit: (index: number) => void;
}) {
  if (!steps.length) return <section className="card p-5 text-sm text-text-muted">
    Adicione um passo ou use a criação guiada para iniciar o fluxograma.
  </section>;

  return <section className="card p-4 sm:p-6" aria-label="Fluxograma do caso de teste">
    <div className="mx-auto max-w-3xl">
      <div className="w-fit rounded-full border border-border bg-surface-2 px-4 py-2 text-sm font-semibold">Início</div>
      <ol>
        {steps.map((step, index) => <li key={step.id ?? step._id ?? index}>
          <ArrowDown className="my-1 ml-5 text-primary" size={16} aria-hidden="true" />
          <button type="button" className="flow-step" onClick={() => onEdit(index)}>
            <span className="section-icon" aria-hidden="true">{index + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold break-words">{step.label || labelFor(step.type)}</span>
              <span className="block text-xs text-text-muted">
                {step.type === 'reference' ? 'Referência do acervo' : labelFor(step.type)}
              </span>
            </span>
            <Pencil className="shrink-0 text-primary" size={16} aria-hidden="true" />
          </button>
        </li>)}
      </ol>
      <ArrowDown className="my-1 ml-5 text-primary" size={16} aria-hidden="true" />
      <div className="w-fit rounded-full border border-border bg-surface-2 px-4 py-2 text-sm font-semibold">Fim</div>
    </div>
  </section>;
}
