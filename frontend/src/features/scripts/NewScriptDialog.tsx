import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import type { ProjectItem } from './types';

export interface NewScriptDialogProps {
  open: boolean;
  onClose: () => void;
  projects: ProjectItem[];
  isPending: boolean;
  onCreate: (params: { projectId: string; filename: string }, onSuccess: () => void) => void;
}

export function NewScriptDialog({ open, onClose, projects, isPending, onCreate }: NewScriptDialogProps) {
  const [name, setName] = useState('');
  const [projectId, setProjectId] = useState('');

  function handleSubmit() {
    if (!name.trim() || !projectId) return;
    const trimmed = name.trim();
    const filename = trimmed.endsWith('.spec.js') ? trimmed : `${trimmed}.spec.js`;
    onCreate({ projectId, filename }, () => {
      setName('');
    });
  }

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      size="sm"
      eyebrow="Novo Arquivo Playwright"
      title="Novo Script"
      footer={
        <>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            onClick={handleSubmit}
            disabled={!name.trim() || !projectId || isPending}
          >
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Criar
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="text-xs text-[var(--text-muted)] mb-1 block">Projeto</label>
          <select className="input w-full" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Selecione um projeto...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-[var(--text-muted)] mb-1 block">Nome do arquivo</label>
          <input
            className="input w-full font-mono"
            placeholder="meu-teste.spec.js"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          />
          <p className="text-xs text-[var(--text-muted)] mt-1">Deve terminar com .spec.js ou .test.js</p>
        </div>
      </div>
    </TechnicalDialog>
  );
}
