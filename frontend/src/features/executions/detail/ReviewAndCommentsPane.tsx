import { Loader2, Save, Send, ShieldCheck } from 'lucide-react';
import type { ExecutionCommentDto } from '../../../lib/api';
import { formatTimeMs, type ReviewStatus } from './executionMetrics';

export default function ReviewAndCommentsPane({
  canWrite,
  reviewStatus,
  setReviewStatus,
  reviewNote,
  setReviewNote,
  savePending,
  onSaveReview,
  comments,
  viewerCurrentTimeMs,
  commentDraft,
  setCommentDraft,
  commentPending,
  onAddComment,
}: {
  canWrite: boolean;
  reviewStatus: ReviewStatus;
  setReviewStatus: (status: ReviewStatus) => void;
  reviewNote: string;
  setReviewNote: (note: string) => void;
  savePending: boolean;
  onSaveReview: () => void;
  comments: ExecutionCommentDto[];
  viewerCurrentTimeMs: number;
  commentDraft: string;
  setCommentDraft: (value: string) => void;
  commentPending: boolean;
  onAddComment: () => void;
}) {
  return (
    <div className="space-y-4">
      <section aria-label="Parecer de Homologação Humana" className="oc-pane overflow-hidden">
        <div className="oc-pane-head">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>[02] PARECER DE HOMOLOGAÇÃO</span>
          </div>
          <span className="oc-role-badge" data-tone="crimson">
            QA
          </span>
        </div>
        <div className="p-4 space-y-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Decisão do QA / Homologador
            <select
              className="input mt-1 text-xs"
              value={reviewStatus}
              disabled={!canWrite}
              onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
            >
              <option value="pending">Pendente</option>
              <option value="approved">Aprovado</option>
              <option value="approved_with_remarks">Aprovado com Ressalvas</option>
              <option value="rejected">Reprovado</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Observações / Evidência de parecer
            <textarea
              rows={3}
              className="input mt-1 text-xs"
              placeholder="Descreva ressalvas, defeito encontrado ou validação humana..."
              value={reviewNote}
              readOnly={!canWrite}
              onChange={(e) => setReviewNote(e.target.value)}
            />
          </label>
          {canWrite && (
            <button type="button" onClick={onSaveReview} disabled={savePending} className="btn-primary w-full min-h-9 py-1.5 text-xs">
              {savePending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salvar Parecer</span>
            </button>
          )}
        </div>
      </section>

      <section aria-label="Comentários da execução" className="oc-pane overflow-hidden">
        <div className="oc-pane-head">
          <span>COMENTÁRIOS ({comments.length})</span>
          {viewerCurrentTimeMs > 0 && (
            <span className="text-[11px] font-mono" style={{ color: 'var(--cyan)' }}>
              @ {formatTimeMs(viewerCurrentTimeMs)}
            </span>
          )}
        </div>
        <div className="p-4 space-y-2.5">
          {canWrite && (
            <>
              <textarea
                className="input min-h-[68px] text-xs w-full"
                placeholder="Adicionar comentário técnico..."
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn-secondary w-full min-h-8 py-1 text-xs"
                disabled={!commentDraft.trim() || commentPending}
                onClick={onAddComment}
              >
                {commentPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                <span>Comentar</span>
              </button>
            </>
          )}
          {comments.length > 0 && (
            <ul className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
              {comments.map((c) => (
                <li key={c.id} className="rounded-lg bg-[var(--surface-2)] p-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">{c.user_name || 'Usuário'}: </span>
                  <span className="text-[var(--text-muted)]">{c.content}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
