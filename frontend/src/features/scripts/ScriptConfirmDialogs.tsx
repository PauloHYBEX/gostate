import { Loader2, Trash2 } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import type { ScriptItem } from './types';

export interface DiscardScriptDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DiscardScriptDialog({ open, onCancel, onConfirm }: DiscardScriptDialogProps) {
  return (
    <TechnicalDialog
      open={open}
      onClose={onCancel}
      size="sm"
      eyebrow="Alterações Pendentes"
      title="Alterações não salvas"
      footer={
        <>
          <button type="button" className="btn-secondary text-xs" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" onClick={onConfirm}>
            Descartar e abrir
          </button>
        </>
      }
    >
      <p className="text-sm prose-copy text-[var(--text-muted)]">
        Há alterações não salvas neste script. Deseja descartá-las e abrir outro script?
      </p>
    </TechnicalDialog>
  );
}

export interface DeleteScriptDialogProps {
  script: ScriptItem | null;
  open: boolean;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteScriptDialog({ script, open, isPending, onCancel, onConfirm }: DeleteScriptDialogProps) {
  return (
    <TechnicalDialog
      open={Boolean(open && script)}
      onClose={onCancel}
      size="sm"
      eyebrow="Confirmar Remoção"
      title="Excluir script"
      footer={
        <>
          <button type="button" className="btn-secondary text-xs" onClick={onCancel} disabled={isPending}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" onClick={onConfirm} disabled={isPending}>
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            <span>Excluir</span>
          </button>
        </>
      }
    >
      {script && (
        <div className="space-y-2">
          <p className="text-sm text-[var(--text-muted)]">
            Deseja excluir <span className="font-mono text-[var(--text)]">{script.filename}</span>?
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            O histórico de execuções será preservado, mas o script deixará de aparecer na lista.
          </p>
        </div>
      )}
    </TechnicalDialog>
  );
}
